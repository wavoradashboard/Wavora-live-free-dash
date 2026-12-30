import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import {
  commitDb,
  getSessionSecret,
  hashPassword,
  makeId,
  readDb,
  readFreshDb,
  sanitizeUser,
  saveLocalSnapshot,
  setCachedDb,
  UPLOADS_DIR,
  verifyPassword,
  type DatabaseState,
  type StoredUser,
} from './server/store.ts';
import {
  abortR2MultipartUpload,
  completeR2MultipartUpload,
  createR2MultipartUpload,
  createSupabaseSignedUploadUrl,
  deleteObjectFromR2,
  deleteObjectFromSupabaseStorage,
  deleteRowFromSupabase,
  deleteRowsByColumnFromSupabase,
  extractR2KeyFromUrl,
  extractSupabaseKeyFromUrl,
  getAllowedStorageOrigins,
  getCoverThumbCarrierId,
  getPearCoverReviewCarrierId,
  getR2PublicUrlForKey,
  getR2SignedDownloadUrl,
  getR2SignedUploadUrl,
  getReleaseResubmittedCarrierId,
  getSupabaseSignedDownloadUrl,
  getSupabaseStorageBucket,
  getSupabaseStoragePublicUrl,
  isR2Configured,
  isSupabaseConfigured,
  isSupabaseStorageConfigured,
  loadDatabaseFromSupabase,
  pingSupabase,
  pushDatabaseToSupabase,
  SUPABASE_STORAGE_MAX_BYTES,
  uploadBufferToR2,
  uploadBufferToSupabaseStorage,
  uploadR2MultipartPart,
} from './server/cloud.ts';
import { mergeWavoraMigrationSeed, MIGRATED_COVER_ASSETS } from './server/migrationSeed.ts';
import {
  isEmailConfigured,
  notifyNewArtistApplication,
  notifyReleaseStatusChanged,
  notifyReleaseSubmitted,
  notifyUserAccountStatusChanged,
  sendVerificationOtpEmail,
} from './server/email.ts';
import { askPear, buildPearContext, isPearConfigured, reviewCoverArtWithPear, streamPear, stripAdminPearFields } from './server/pear.ts';
import type {
  ArtistProfile,
  BroadcastMessage,
  LabelRecord,
  OACRequest,
  PayoutRequest,
  ReleaseRecord,
  RoyaltyStatement,
  SpotifyMappingRequest,
  SupportTicket,
  TrackItem,
} from './src/types.ts';

if (fs.existsSync('.env.local')) {
  dotenv.config({ path: '.env.local' });
}
dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30;
const SESSION_COOKIE_NAME = 'wavora_session';

function signToken(userId: string): string {
  const secret = getSessionSecret();
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, exp: Date.now() + SESSION_TTL_MS }),
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token: string): string | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;
  const secret = getSessionSecret();
  const expected = crypto
    .createHmac('sha256', secret)
    .update(payload)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      uid?: string;
      exp?: number;
    };
    if (!parsed.uid || !parsed.exp || parsed.exp < Date.now()) return null;
    return parsed.uid;
  } catch {
    return null;
  }
}

function readCookie(req: Request, name: string): string | null {
  const header = req.headers.cookie;
  if (!header) return null;
  const pairs = header.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(pair.slice(idx + 1).trim());
    }
  }
  return null;
}

function isHttpsRequest(req: Request): boolean {
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0]?.trim().toLowerCase();
  return req.secure || proto === 'https';
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  const maxAge = Math.floor(SESSION_TTL_MS / 1000);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
    'Path=/',
    `Max-Age=${maxAge}`,
    'HttpOnly',
    isHttpsRequest(req) ? 'SameSite=None; Secure' : 'SameSite=Lax',
  ];
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(req: Request, res: Response): void {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'Max-Age=0',
    'HttpOnly',
    isHttpsRequest(req) ? 'SameSite=None; Secure' : 'SameSite=Lax',
  ];
  res.setHeader('Set-Cookie', parts.join('; '));
}

interface AuthedRequest extends Request {
  currentUser?: StoredUser;
  freshDb?: DatabaseState;
}

type AsyncRouteHandler = (
  req: AuthedRequest,
  res: Response,
  next: NextFunction,
) => Promise<void> | void;

function asyncRoute(fn: AsyncRouteHandler) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req as AuthedRequest, res, next)).catch(next);
  };
}

function formatUpstreamApiError(
  err: unknown,
  fallback: string,
  defaultStatus = 502,
): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err || '');
  const codeStatus =
    (err as { status?: number; statusCode?: number; $metadata?: { httpStatusCode?: number } })?.status ||
    (err as { statusCode?: number })?.statusCode ||
    (err as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode;
  if (
    codeStatus === 429 ||
    /\b429\b|RESOURCE_EXHAUSTED|SlowDown|rate[\s_-]*(?:limit|exceeded)|too many requests/i.test(raw)
  ) {
    return {
      status: 429,
      message: 'Service is receiving too many requests right now. Please wait a few seconds and retry.',
    };
  }
  return {
    status: codeStatus && codeStatus >= 400 && codeStatus < 600 ? codeStatus : defaultStatus,
    message: raw.trim() || fallback,
  };
}

async function getBearerUser(
  req: Request,
): Promise<{ user: StoredUser; db: DatabaseState } | null> {
  const authHeader = req.headers.authorization;
  let token =
    authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    token = readCookie(req, SESSION_COOKIE_NAME) || '';
  }
  if (!token) return null;
  const uid = verifyToken(token);
  if (!uid) return null;
  const db = await readFreshDb();
  const user = db.users.find((u) => u.id === uid) ?? null;
  if (!user) return null;
  return { user, db };
}

const requireAuth = asyncRoute(async (req: AuthedRequest, res: Response, next: NextFunction) => {
  const resolved = await getBearerUser(req);
  if (!resolved) {
    res.status(401).json({ error: 'Please sign in to access your dashboard.' });
    return;
  }
  const { user, db } = resolved;
  if (user.role !== 'admin' && user.status !== 'approved') {
    res.status(403).json({
      error:
        user.status === 'rejected'
          ? 'Your application was rejected. Contact support for help.'
          : 'Your application is pending admin approval. Please check back once approved.',
    });
    return;
  }
  req.currentUser = user;
  req.freshDb = db;
  next();
});

// Fast auth path for latency-critical Pear AI endpoints: uses in-memory DB snapshot
// (avoids ~320ms remote roundtrip on every message or cover scan), falling back to readFreshDb if unknown.
let lastBgRefreshAt = 0;
function triggerBackgroundDbRefresh() {
  const now = Date.now();
  if (now - lastBgRefreshAt < 20_000) return;
  lastBgRefreshAt = now;
  readFreshDb().catch(() => {
    // Non-fatal background refresh
  });
}

const requireAuthFast = asyncRoute(async (req: AuthedRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  let token =
    authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    token = readCookie(req, SESSION_COOKIE_NAME) || '';
  }
  const uid = token ? verifyToken(token) : null;
  if (!uid) {
    res.status(401).json({ error: 'Please sign in to access your dashboard.' });
    return;
  }

  let db = readDb();
  let user = db.users.find((u) => u.id === uid) ?? null;
  if (!user) {
    db = await readFreshDb();
    user = db.users.find((u) => u.id === uid) ?? null;
  } else {
    triggerBackgroundDbRefresh();
  }

  if (!user) {
    res.status(401).json({ error: 'Please sign in to access your dashboard.' });
    return;
  }
  if (user.role !== 'admin' && user.status !== 'approved') {
    res.status(403).json({
      error:
        user.status === 'rejected'
          ? 'Your application was rejected. Contact support for help.'
          : 'Your application is pending admin approval. Please check back once approved.',
    });
    return;
  }
  req.currentUser = user;
  req.freshDb = db;
  next();
});

const requireAdmin = asyncRoute(async (req: AuthedRequest, res: Response, next: NextFunction) => {
  const resolved = await getBearerUser(req);
  if (!resolved) {
    res.status(401).json({ error: 'Please sign in to access this workspace.' });
    return;
  }
  const { user, db } = resolved;
  if (user.role !== 'admin') {
    res.status(403).json({ error: 'Administrator access required.' });
    return;
  }
  req.currentUser = user;
  req.freshDb = db;
  next();
});

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    cb(null, UPLOADS_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').replace(/[^a-zA-Z0-9.]/g, '').slice(0, 10);
    cb(null, `${Date.now()}_${crypto.randomBytes(6).toString('hex')}${ext}`);
  },
});

const MAX_UPLOAD_BYTES = 120 * 1024 * 1024; // 120 MB for uncompressed 24-bit WAV masters

function normalizeUploadMime(originalName: string, mimeType: string): string | null {
  const lowerName = (originalName || '').toLowerCase();
  const ext = path.extname(lowerName);
  const mime = (mimeType || '').toLowerCase().trim();

  if (ext === '.wav' || ext === '.wave') return 'audio/wav';
  if (ext === '.mp3') return 'audio/mpeg';
  if (ext === '.flac') return 'audio/flac';
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';

  if (
    mime === 'audio/wav' ||
    mime === 'audio/x-wav' ||
    mime === 'audio/wave' ||
    mime === 'audio/vnd.wave' ||
    mime === 'audio/x-pn-wav' ||
    mime === 'audio/l16'
  ) {
    return 'audio/wav';
  }
  if (mime === 'audio/mpeg' || mime === 'audio/mp3') return 'audio/mpeg';
  if (mime === 'audio/flac' || mime === 'audio/x-flac') return 'audio/flac';
  if (mime === 'image/jpeg') return 'image/jpeg';
  if (mime === 'image/png') return 'image/png';
  if (mime === 'image/webp') return 'image/webp';
  return null;
}

function hasFullName(value: string): boolean {
  const clean = value.trim().replace(/\s+/g, ' ');
  if (clean.length < 5) return false;
  const parts = clean.split(' ').filter(Boolean);
  if (parts.length < 2) return false;
  return parts.some((p) => p.replace(/[^a-zA-Z\u00C0-\u024F\u0900-\u0D7F]/g, '').length >= 2);
}

function slugifyFolderName(raw: string, fallback: string): string {
  const slug = raw
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return slug || fallback;
}

function getArtistUploadFolder(
  requestedArtistName: string | undefined,
  user: StoredUser,
): string {
  const candidate = (requestedArtistName || '').trim() || user.stageName || user.name || '';
  const fallback = slugifyFolderName(user.stageName || user.name || '', user.id);
  return slugifyFolderName(candidate, fallback);
}

const recentReservedKeys = new Map<string, number>();

function buildR2StorageKey({
  artistName,
  songTitle,
  originalName,
  normalizedMime,
  user,
  existingKeys,
}: {
  artistName?: string;
  songTitle?: string;
  originalName: string;
  normalizedMime: string;
  user: StoredUser;
  existingKeys: Set<string>;
}): string {
  const artistFolder = getArtistUploadFolder(artistName, user);
  const rawExt = path
    .extname(originalName || '')
    .replace(/[^a-zA-Z0-9.]/g, '')
    .toLowerCase()
    .slice(0, 10);
  const ext =
    rawExt ||
    (normalizedMime === 'audio/wav'
      ? '.wav'
      : normalizedMime === 'audio/mpeg'
        ? '.mp3'
        : normalizedMime === 'audio/flac'
          ? '.flac'
          : normalizedMime === 'image/png'
            ? '.png'
            : normalizedMime === 'image/webp'
              ? '.webp'
              : '.jpg');

  const isImage = normalizedMime.startsWith('image/');
  const originalBase = path.basename(originalName || '', path.extname(originalName || ''));
  const rawTitle = (songTitle || '').trim() || originalBase;
  let baseSlug = slugifyFolderName(rawTitle, isImage ? 'release-artwork' : 'audio-master');
  if (isImage && !baseSlug.endsWith('-cover')) {
    baseSlug = `${baseSlug.slice(0, 54)}-cover`;
  }

  const now = Date.now();
  for (const [k, exp] of recentReservedKeys.entries()) {
    if (exp <= now) recentReservedKeys.delete(k);
  }

  let candidate = `uploads/${artistFolder}/${baseSlug}${ext}`;
  let counter = 2;
  while (existingKeys.has(candidate) || recentReservedKeys.has(candidate)) {
    candidate = `uploads/${artistFolder}/${baseSlug}-${counter}${ext}`;
    counter += 1;
  }
  recentReservedKeys.set(candidate, now + 15 * 60 * 1000);
  return candidate;
}

function signUploadProof(
  id: string,
  storageKey: string,
  userId: string,
  contentType: string,
  uploadId = '',
): string {
  return crypto
    .createHmac('sha256', getSessionSecret())
    .update(`upload-v1|${id}|${storageKey}|${userId}|${contentType}|${uploadId}`)
    .digest('base64url');
}

function verifyUploadProof(
  proof: string,
  id: string,
  storageKey: string,
  userId: string,
  contentType: string,
  uploadId = '',
): boolean {
  const expected = signUploadProof(id, storageKey, userId, contentType, uploadId);
  const a = Buffer.from(proof);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

const upload = multer({
  storage,
  limits: { fileSize: MAX_UPLOAD_BYTES },
  fileFilter: (_req, file, cb) => {
    if (normalizeUploadMime(file.originalname || '', file.mimetype || '')) {
      cb(null, true);
      return;
    }
    cb(new Error('Unsupported file type. Upload PNG/JPG/WEBP artwork or WAV/MP3/FLAC audio.'));
  },
});

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '5mb' }));

app.use(
  '/api',
  asyncRoute(async (_req, res, next) => {
    await ensureServerReady();
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    next();
  }),
);

app.get(
  '/api/health',
  asyncRoute(async (_req, res) => {
    const sb = await pingSupabase();
    res.json({
      ok: !sb.configured || sb.connected,
      supabaseConfigured: sb.configured,
      supabaseConnected: sb.connected,
      supabaseLatencyMs: sb.latencyMs ?? null,
      ...(sb.error ? { supabaseError: sb.error } : {}),
      r2Configured: isR2Configured(),
      supabaseStorageConfigured: isSupabaseStorageConfigured(),
      supabaseStorageBucket: getSupabaseStorageBucket(),
      emailConfigured: isEmailConfigured(),
      pearConfigured: isPearConfigured(),
    });
  }),
);

// Serve uploaded cover art & audio masters safely (Cloudflare R2 or confined local disk)
app.get(
  '/api/files/:fileId',
  asyncRoute(async (req, res) => {
    const db = await readFreshDb();
    const meta = db.files.find((f) => f.id === req.params.fileId);
    if (!meta) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }
    const rawBaseName = path.basename(
      meta.safeFilename || meta.originalName || meta.diskName || 'download',
    );
    const existingExt = path.extname(rawBaseName).replace(/[^a-zA-Z0-9.]/g, '').toLowerCase();
    const diskExt = path.extname(meta.diskName || '').replace(/[^a-zA-Z0-9.]/g, '').toLowerCase();
    const mimeFallbackExt =
      meta.mimeType === 'audio/wav'
        ? '.wav'
        : meta.mimeType === 'audio/mpeg'
          ? '.mp3'
          : meta.mimeType === 'audio/flac'
            ? '.flac'
            : meta.mimeType === 'image/png'
              ? '.png'
              : meta.mimeType === 'image/webp'
                ? '.webp'
                : meta.mimeType === 'image/jpeg'
                  ? '.jpg'
                  : '';
    const finalExt = existingExt || diskExt || mimeFallbackExt;
    const baseWithoutExt = (existingExt ? rawBaseName.slice(0, -existingExt.length) : rawBaseName)
      .replace(/[^a-zA-Z0-9._-]/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 140) || 'wavora-file';
    const cleanName = `${baseWithoutExt}${finalExt}`;
    const preferredDownloadName = meta.safeFilename?.trim() || cleanName;
    if (meta.publicUrl && /^https?:\/\//i.test(meta.publicUrl)) {
      try {
        const targetUrl = new URL(meta.publicUrl);
        if (
          req.query.download === '1' &&
          /\/storage\/v1\/object\/(?:public|sign)\//.test(targetUrl.pathname)
        ) {
          targetUrl.searchParams.set('download', preferredDownloadName);
        }
        res.redirect(302, targetUrl.toString());
        return;
      } catch {
        // Fall back to provider lookup if malformed
      }
    }
    if (meta.provider === 'r2' && isR2Configured()) {
      try {
        const signed = await getR2SignedDownloadUrl(
          meta.diskName,
          req.query.download === '1' ? cleanName : undefined,
        );
        res.redirect(302, signed);
        return;
      } catch (err) {
        res.status(502).json({ error: err instanceof Error ? err.message : 'Unable to fetch file from R2.' });
        return;
      }
    }
    if (meta.provider === 'supabase' && isSupabaseStorageConfigured()) {
      try {
        if (req.query.download === '1') {
          const signed = await getSupabaseSignedDownloadUrl(meta.diskName, cleanName);
          res.redirect(302, signed);
          return;
        }
        const pubUrl = getSupabaseStoragePublicUrl(meta.diskName);
        if (pubUrl) {
          res.redirect(302, pubUrl);
          return;
        }
        const signed = await getSupabaseSignedDownloadUrl(meta.diskName);
        res.redirect(302, signed);
        return;
      } catch (err) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Unable to fetch file from Supabase Storage.',
        });
        return;
      }
    }
  const baseDir = path.resolve(UPLOADS_DIR);
  const safePath = path.resolve(baseDir, path.basename(meta.diskName));
  if (!safePath.startsWith(baseDir + path.sep) || !fs.existsSync(safePath)) {
    res.status(404).json({ error: 'File missing on disk.' });
    return;
  }
  res.setHeader('Content-Type', meta.mimeType || 'application/octet-stream');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.query.download === '1') {
    res.setHeader('Content-Disposition', `attachment; filename="${cleanName}"`);
  }
  res.sendFile(safePath);
  }),
);

// Direct-to-Cloudflare-R2 (or automatic Supabase Storage backup) presigned upload
const presignSchema = z.object({
  name: z.string().trim().min(1).max(240),
  size: z.number().int().positive().max(MAX_UPLOAD_BYTES, 'File must be 120 MB or smaller.'),
  mimeType: z.string().trim().max(120).default('application/octet-stream'),
  artistName: z.string().trim().max(160).optional(),
  songTitle: z.string().trim().max(160).optional(),
  preferredProvider: z.enum(['r2', 'supabase']).optional(),
});

app.post(
  '/api/upload/presign',
  requireAuth,
  asyncRoute(async (req: AuthedRequest, res: Response) => {
    const parsed = presignSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid file details.' });
      return;
    }
    const normalizedMime = normalizeUploadMime(parsed.data.name, parsed.data.mimeType);
    if (!normalizedMime) {
      res.status(400).json({ error: 'Unsupported file type. Upload JPG/PNG/WEBP artwork or WAV/MP3/FLAC audio.' });
      return;
    }
    if (!req.currentUser) {
      res.json({ useDirectUpload: false });
      return;
    }

    const db = req.freshDb ?? (await readFreshDb());
    const id = makeId('file');
    const storageKey = buildR2StorageKey({
      artistName: parsed.data.artistName,
      songTitle: parsed.data.songTitle,
      originalName: parsed.data.name,
      normalizedMime,
      user: req.currentUser,
      existingKeys: new Set(db.files.map((f) => f.diskName)),
    });

    const wantR2 = parsed.data.preferredProvider !== 'supabase' && isR2Configured();
    let r2ErrMessage = '';

    if (wantR2) {
      try {
        const uploadUrl = await getR2SignedUploadUrl(storageKey, normalizedMime);
        const directUrl = getR2PublicUrlForKey(storageKey);
        const uploadToken = signUploadProof(id, storageKey, req.currentUser.id, normalizedMime);
        res.json({
          useDirectUpload: true,
          provider: 'r2',
          id,
          storageKey,
          uploadUrl,
          uploadToken,
          publicUrl: directUrl || `/api/files/${id}`,
          downloadUrl: `/api/files/${id}?download=1`,
          contentType: normalizedMime,
        });
        return;
      } catch (err) {
        r2ErrMessage = err instanceof Error ? err.message : 'Unable to prepare direct R2 upload.';
        console.warn('R2 presign failed, trying Supabase Storage backup:', r2ErrMessage);
      }
    }

    // Automatic fallback to Supabase Storage backup bucket (wavora-free)
    if (isSupabaseStorageConfigured()) {
      if (parsed.data.size > SUPABASE_STORAGE_MAX_BYTES) {
        res.json({
          useDirectUpload: false,
          reason: `File exceeds Supabase Free backup limit (50 MB).${r2ErrMessage ? ` R2 error: ${r2ErrMessage}` : ''}`,
        });
        return;
      }
      try {
        const signed = await createSupabaseSignedUploadUrl(storageKey);
        const uploadToken = signUploadProof(
          id,
          storageKey,
          req.currentUser.id,
          normalizedMime,
          'supabase',
        );
        res.json({
          useDirectUpload: true,
          provider: 'supabase',
          id,
          storageKey,
          uploadUrl: signed.signedUrl,
          uploadToken,
          publicUrl: signed.publicUrl || `/api/files/${id}`,
          downloadUrl: `/api/files/${id}?download=1`,
          contentType: normalizedMime,
        });
        return;
      } catch (sbErr) {
        console.warn(
          'Supabase Storage presign failed:',
          sbErr instanceof Error ? sbErr.message : sbErr,
        );
      }
    }

    if (r2ErrMessage) {
      res.status(502).json({ error: r2ErrMessage });
      return;
    }
    res.json({ useDirectUpload: false });
  }),
);

const completeUploadSchema = z.object({
  id: z.string().regex(/^file_[a-zA-Z0-9_-]+$/, 'Invalid file ID.'),
  storageKey: z.string().trim().min(1).max(300),
  uploadToken: z.string().trim().min(10).max(200),
  name: z.string().trim().min(1).max(240),
  size: z.number().int().positive().max(MAX_UPLOAD_BYTES),
  mimeType: z.string().trim().max(120),
  provider: z.enum(['r2', 'supabase']).optional(),
});

app.post(
  '/api/upload/complete',
  requireAuth,
  asyncRoute(async (req: AuthedRequest, res: Response) => {
    const parsed = completeUploadSchema.safeParse(req.body);
    if (!parsed.success || !req.currentUser) {
      res.status(400).json({ error: parsed.error?.issues[0]?.message || 'Invalid upload completion payload.' });
      return;
    }
    const normalizedMime = normalizeUploadMime(parsed.data.name, parsed.data.mimeType);
    if (!normalizedMime) {
      res.status(400).json({ error: 'Unsupported file type.' });
      return;
    }
    const provider: 'r2' | 'supabase' = parsed.data.provider === 'supabase' ? 'supabase' : 'r2';
    if (provider === 'supabase' && parsed.data.size > SUPABASE_STORAGE_MAX_BYTES) {
      res.status(400).json({ error: 'File exceeds Supabase Free backup limit (50 MB).' });
      return;
    }
    if (
      parsed.data.storageKey.includes('..') ||
      !parsed.data.storageKey.startsWith('uploads/') ||
      !verifyUploadProof(
        parsed.data.uploadToken,
        parsed.data.id,
        parsed.data.storageKey,
        req.currentUser.id,
        normalizedMime,
        provider === 'supabase' ? 'supabase' : '',
      )
    ) {
      res.status(403).json({ error: 'Invalid upload verification token.' });
      return;
    }
    const db = await readFreshDb();
    const existing = db.files.find((f) => f.id === parsed.data.id);
    if (existing && existing.uploadedBy !== req.currentUser.id) {
      res.status(403).json({ error: 'File ownership mismatch.' });
      return;
    }
    if (!existing) {
      db.files.push({
        id: parsed.data.id,
        originalName: parsed.data.name,
        mimeType: normalizedMime,
        diskName: parsed.data.storageKey,
        size: parsed.data.size,
        uploadedBy: req.currentUser.id,
        createdAt: new Date().toISOString(),
        provider,
      });
      await commitDb(db, ['files']);
    }
    const directUrl =
      provider === 'supabase'
        ? getSupabaseStoragePublicUrl(parsed.data.storageKey)
        : getR2PublicUrlForKey(parsed.data.storageKey);
    res.json({
      id: parsed.data.id,
      url: directUrl || `/api/files/${parsed.data.id}`,
      downloadUrl: `/api/files/${parsed.data.id}?download=1`,
      name: parsed.data.name,
      size: parsed.data.size,
      mimeType: normalizedMime,
      provider,
    });
  }),
);

// Chunked Multipart Upload via backend -> Cloudflare R2 (bypasses both 4.5MB Vercel limit AND R2 CORS!)
app.post(
  '/api/upload/multipart/start',
  requireAuth,
  asyncRoute(async (req: AuthedRequest, res: Response) => {
    const parsed = presignSchema.safeParse(req.body);
    if (!parsed.success || !req.currentUser) {
      res.status(400).json({ error: parsed.error?.issues[0]?.message || 'Invalid file details.' });
      return;
    }
    if (!isR2Configured()) {
      res.status(503).json({ error: 'Cloudflare R2 is not configured for multipart upload.' });
      return;
    }
    const normalizedMime = normalizeUploadMime(parsed.data.name, parsed.data.mimeType);
    if (!normalizedMime) {
      res.status(400).json({ error: 'Unsupported file type. Upload JPG/PNG/WEBP artwork or WAV/MP3/FLAC audio.' });
      return;
    }
    try {
      const db = req.freshDb ?? (await readFreshDb());
      const id = makeId('file');
      const storageKey = buildR2StorageKey({
        artistName: parsed.data.artistName,
        songTitle: parsed.data.songTitle,
        originalName: parsed.data.name,
        normalizedMime,
        user: req.currentUser,
        existingKeys: new Set(db.files.map((f) => f.diskName)),
      });
      const uploadId = await createR2MultipartUpload(storageKey, normalizedMime);
      const uploadToken = signUploadProof(id, storageKey, req.currentUser.id, normalizedMime, uploadId);
      res.json({
        id,
        storageKey,
        uploadId,
        uploadToken,
        contentType: normalizedMime,
      });
    } catch (err) {
      const formatted = formatUpstreamApiError(err, 'Unable to start multipart upload.');
      res.status(formatted.status).json({ error: formatted.message });
    }
  }),
);

app.post(
  '/api/upload/multipart/part',
  requireAuth,
  express.raw({ type: 'application/octet-stream', limit: '8mb' }),
  async (req: AuthedRequest, res: Response) => {
    if (!req.currentUser) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const id = String(req.headers['x-file-id'] || '').trim();
    const storageKey = String(req.headers['x-storage-key'] || '').trim();
    const uploadId = String(req.headers['x-upload-id'] || '').trim();
    const uploadToken = String(req.headers['x-upload-token'] || '').trim();
    const contentType = String(req.headers['x-file-mime'] || '').trim();
    const partNumber = Number(req.headers['x-part-number'] || 0);

    if (
      !id ||
      !storageKey ||
      !uploadId ||
      !uploadToken ||
      !contentType ||
      !Number.isInteger(partNumber) ||
      partNumber < 1 ||
      partNumber > 10000
    ) {
      res.status(400).json({ error: 'Invalid upload part metadata.' });
      return;
    }
    if (
      storageKey.includes('..') ||
      !storageKey.startsWith('uploads/') ||
      !verifyUploadProof(uploadToken, id, storageKey, req.currentUser.id, contentType, uploadId)
    ) {
      res.status(403).json({ error: 'Invalid upload verification token.' });
      return;
    }
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      res.status(400).json({ error: 'Empty upload chunk.' });
      return;
    }
    try {
      const eTag = await uploadR2MultipartPart(storageKey, uploadId, partNumber, req.body);
      res.json({ partNumber, eTag });
    } catch (err) {
      const formatted = formatUpstreamApiError(err, `Failed to upload chunk ${partNumber}.`);
      res.status(formatted.status).json({ error: formatted.message });
    }
  },
);

const multipartCompleteSchema = z.object({
  id: z.string().regex(/^file_[a-zA-Z0-9_-]+$/, 'Invalid file ID.'),
  storageKey: z.string().trim().min(1).max(300),
  uploadId: z.string().trim().min(1).max(300),
  uploadToken: z.string().trim().min(10).max(200),
  name: z.string().trim().min(1).max(240),
  size: z.number().int().positive().max(MAX_UPLOAD_BYTES),
  mimeType: z.string().trim().max(120),
  parts: z
    .array(
      z.object({
        partNumber: z.number().int().min(1).max(10000),
        eTag: z.string().trim().min(1).max(200),
      }),
    )
    .min(1)
    .max(200),
});

app.post(
  '/api/upload/multipart/complete',
  requireAuth,
  asyncRoute(async (req: AuthedRequest, res: Response) => {
    const parsed = multipartCompleteSchema.safeParse(req.body);
    if (!parsed.success || !req.currentUser) {
      res.status(400).json({ error: parsed.error?.issues[0]?.message || 'Invalid multipart completion payload.' });
      return;
    }
    const normalizedMime = normalizeUploadMime(parsed.data.name, parsed.data.mimeType);
    if (!normalizedMime) {
      res.status(400).json({ error: 'Unsupported file type.' });
      return;
    }
    if (
      parsed.data.storageKey.includes('..') ||
      !parsed.data.storageKey.startsWith('uploads/') ||
      !verifyUploadProof(
        parsed.data.uploadToken,
        parsed.data.id,
        parsed.data.storageKey,
        req.currentUser.id,
        normalizedMime,
        parsed.data.uploadId,
      )
    ) {
      res.status(403).json({ error: 'Invalid upload verification token.' });
      return;
    }
    try {
      const directUrl = await completeR2MultipartUpload(
        parsed.data.storageKey,
        parsed.data.uploadId,
        parsed.data.parts,
      );
      const db = await readFreshDb();
      if (!db.files.some((f) => f.id === parsed.data.id)) {
        db.files.push({
          id: parsed.data.id,
          originalName: parsed.data.name,
          mimeType: normalizedMime,
          diskName: parsed.data.storageKey,
          size: parsed.data.size,
          uploadedBy: req.currentUser.id,
          createdAt: new Date().toISOString(),
          provider: 'r2',
        });
        await commitDb(db, ['files']);
      }
      res.json({
        id: parsed.data.id,
        url: directUrl || `/api/files/${parsed.data.id}`,
        downloadUrl: `/api/files/${parsed.data.id}?download=1`,
        name: parsed.data.name,
        size: parsed.data.size,
        mimeType: normalizedMime,
        provider: 'r2',
      });
    } catch (err) {
      const formatted = formatUpstreamApiError(err, 'Unable to finalize uploaded audio file.');
      res.status(formatted.status).json({ error: formatted.message });
    }
  }),
);

app.post(
  '/api/upload/multipart/abort',
  requireAuth,
  asyncRoute(async (req: AuthedRequest, res: Response) => {
    const parsed = z
      .object({
        id: z.string().min(1),
        storageKey: z.string().min(1),
        uploadId: z.string().min(1),
        uploadToken: z.string().min(10),
        mimeType: z.string().min(1),
      })
      .safeParse(req.body);
    if (!parsed.success || !req.currentUser) {
      res.json({ ok: false });
      return;
    }
    if (
      verifyUploadProof(
        parsed.data.uploadToken,
        parsed.data.id,
        parsed.data.storageKey,
        req.currentUser.id,
        parsed.data.mimeType,
        parsed.data.uploadId,
      )
    ) {
      await abortR2MultipartUpload(parsed.data.storageKey, parsed.data.uploadId);
    }
    res.json({ ok: true });
  }),
);

// File upload endpoint (Cloudflare R2 -> automatic Supabase Storage backup -> local disk fallback)
app.post('/api/upload', requireAuth, (req: AuthedRequest, res: Response) => {
  upload.single('file')(req, res, async (err: unknown) => {
    if (err) {
      const message = err instanceof Error ? err.message : 'Upload failed.';
      res.status(400).json({ error: message });
      return;
    }
    if (!req.file || !req.currentUser) {
      res.status(400).json({ error: 'No file received.' });
      return;
    }
    try {
      const normalizedMime =
        normalizeUploadMime(req.file.originalname, req.file.mimetype) ||
        req.file.mimetype ||
        'application/octet-stream';
      const db = await readFreshDb();
      const id = makeId('file');
      let provider: 'local' | 'r2' | 'supabase' = 'local';
      let storageKey = req.file.filename;
      let publicUrl = `/api/files/${id}`;

      const localPath = path.resolve(UPLOADS_DIR, path.basename(req.file.filename));
      const requestedArtist =
        typeof req.body?.artistName === 'string' ? req.body.artistName : undefined;
      const requestedSongTitle =
        typeof req.body?.songTitle === 'string' ? req.body.songTitle : undefined;
      const cloudKey = buildR2StorageKey({
        artistName: requestedArtist,
        songTitle: requestedSongTitle,
        originalName: req.file.originalname,
        normalizedMime,
        user: req.currentUser,
        existingKeys: new Set(db.files.map((f) => f.diskName)),
      });

      const canTryR2 = isR2Configured();
      const canTrySupabase =
        isSupabaseStorageConfigured() && req.file.size <= SUPABASE_STORAGE_MAX_BYTES;

      if (canTryR2 || canTrySupabase) {
        const buffer = fs.readFileSync(localPath);
        if (canTryR2) {
          try {
            const directUrl = await uploadBufferToR2(cloudKey, buffer, normalizedMime);
            provider = 'r2';
            storageKey = cloudKey;
            if (directUrl) publicUrl = directUrl;
          } catch (r2Err) {
            console.warn(
              'R2 upload failed, trying Supabase Storage backup:',
              r2Err instanceof Error ? r2Err.message : r2Err,
            );
          }
        }

        if (provider === 'local' && canTrySupabase) {
          try {
            const directUrl = await uploadBufferToSupabaseStorage(
              cloudKey,
              buffer,
              normalizedMime,
            );
            provider = 'supabase';
            storageKey = cloudKey;
            if (directUrl) publicUrl = directUrl;
          } catch (sbErr) {
            console.warn(
              'Supabase Storage backup upload failed:',
              sbErr instanceof Error ? sbErr.message : sbErr,
            );
          }
        }

        if (provider !== 'local' && fs.existsSync(localPath)) {
          fs.unlinkSync(localPath);
        }
      }

      db.files.push({
        id,
        originalName: req.file.originalname,
        mimeType: normalizedMime,
        diskName: storageKey,
        size: req.file.size,
        uploadedBy: req.currentUser.id,
        createdAt: new Date().toISOString(),
        provider,
      });
      await commitDb(db, ['files']);
      res.json({
        id,
        url: publicUrl,
        downloadUrl: `/api/files/${id}?download=1`,
        name: req.file.originalname,
        size: req.file.size,
        mimeType: normalizedMime,
        provider,
      });
    } catch (uploadErr) {
      const formatted = formatUpstreamApiError(uploadErr, 'File upload failed.');
      res.status(formatted.status).json({ error: formatted.message });
    }
  });
});

// Auth routes
const flexibleEmail = z
  .string()
  .trim()
  .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Enter a valid email address.');

const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_RESEND_COOLDOWN_MS = 30 * 1000;
const OTP_MAX_ATTEMPTS = 5;

const otpChallengeTracker = new Map<string, { attempts: number; consumed: boolean; exp: number }>();
const otpResendWindow = new Map<string, number>();

function cleanupExpiredOtpTrackers() {
  const now = Date.now();
  for (const [cid, entry] of otpChallengeTracker.entries()) {
    if (entry.exp < now) otpChallengeTracker.delete(cid);
  }
  for (const [key, nextAllowedAt] of otpResendWindow.entries()) {
    if (nextAllowedAt < now) otpResendWindow.delete(key);
  }
}

function maskEmailAddress(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return email;
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}${'*'.repeat(Math.max(2, local.length - visible.length))}@${domain}`;
}

function hashOtp(purpose: 'register' | 'forgot-password', cid: string, email: string, otp: string): string {
  return crypto
    .createHmac('sha256', getSessionSecret())
    .update(`otp:${purpose}:${cid}:${email.toLowerCase()}:${otp}`)
    .digest('hex');
}

type OtpChallengePayload =
  | {
      cid: string;
      purpose: 'register';
      email: string;
      name: string;
      stageName: string;
      passwordHash: string;
      iat: number;
      exp: number;
      otpHash: string;
    }
  | {
      cid: string;
      purpose: 'forgot-password';
      uid: string;
      email: string;
      iat: number;
      exp: number;
      otpHash: string;
    };

function createOtpChallenge(
  data:
    | {
        purpose: 'register';
        email: string;
        name: string;
        stageName: string;
        passwordHash: string;
      }
    | {
        purpose: 'forgot-password';
        uid: string;
        email: string;
      },
): {
  cid: string;
  otp: string;
  challengeToken: string;
  maskedEmail: string;
  expiresInSeconds: number;
  resendCooldownSeconds: number;
} {
  cleanupExpiredOtpTrackers();
  const cid = makeId('otp');
  const otp = String(crypto.randomInt(100000, 1000000));
  const iat = Date.now();
  const exp = iat + OTP_TTL_MS;
  const normalizedEmail = data.email.trim().toLowerCase();
  const payloadObj: OtpChallengePayload =
    data.purpose === 'register'
      ? {
          cid,
          purpose: 'register',
          email: normalizedEmail,
          name: data.name,
          stageName: data.stageName,
          passwordHash: data.passwordHash,
          iat,
          exp,
          otpHash: hashOtp('register', cid, normalizedEmail, otp),
        }
      : {
          cid,
          purpose: 'forgot-password',
          uid: data.uid,
          email: normalizedEmail,
          iat,
          exp,
          otpHash: hashOtp('forgot-password', cid, normalizedEmail, otp),
        };
  const payload = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(`otp-v2:${payload}`)
    .digest('base64url');
  otpChallengeTracker.set(cid, { attempts: 0, consumed: false, exp });
  otpResendWindow.set(`${data.purpose}:${normalizedEmail}`, iat + OTP_RESEND_COOLDOWN_MS);
  return {
    cid,
    otp,
    challengeToken: `${payload}.${sig}`,
    maskedEmail: maskEmailAddress(normalizedEmail),
    expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
    resendCooldownSeconds: Math.floor(OTP_RESEND_COOLDOWN_MS / 1000),
  };
}

function verifyOtpChallengeToken<P extends 'register' | 'forgot-password'>(
  token: string,
  expectedPurpose: P,
): Extract<OtpChallengePayload, { purpose: P }> | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;
  const expected = crypto
    .createHmac('sha256', getSessionSecret())
    .update(`otp-v2:${payload}`)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8'),
    ) as Partial<OtpChallengePayload>;
    if (
      !parsed.cid ||
      parsed.purpose !== expectedPurpose ||
      !parsed.email ||
      !parsed.otpHash ||
      !parsed.exp ||
      !parsed.iat ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    if (expectedPurpose === 'register') {
      const reg = parsed as Partial<Extract<OtpChallengePayload, { purpose: 'register' }>>;
      if (!reg.name || !reg.stageName || !reg.passwordHash) return null;
    } else {
      const fp = parsed as Partial<Extract<OtpChallengePayload, { purpose: 'forgot-password' }>>;
      if (!fp.uid) return null;
    }
    return parsed as Extract<OtpChallengePayload, { purpose: P }>;
  } catch {
    return null;
  }
}

const loginSchema = z.object({
  email: flexibleEmail,
  password: z.string().min(1, 'Enter your password.'),
});

app.post(
  '/api/auth/login',
  asyncRoute(async (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid credentials.' });
      return;
    }
    const email = parsed.data.email.trim().toLowerCase();
    const db = await readFreshDb();
    const user = db.users.find((u) => u.email.toLowerCase() === email);
    if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
      res.status(401).json({ error: 'Email or password does not match our records.' });
      return;
    }
    if (user.role !== 'admin' && user.status === 'pending') {
      res.status(403).json({
        error: 'Your application is still pending admin approval. You can sign in once approved.',
      });
      return;
    }
    if (user.role !== 'admin' && user.status === 'rejected') {
      res.status(403).json({
        error: 'Your application was rejected. Contact support if you believe this is a mistake.',
      });
      return;
    }
    const token = signToken(user.id);
    setSessionCookie(req, res, token);
    res.json({ token, user: sanitizeUser(user) });
  }),
);

const registerSchema = z.object({
  name: z.string().trim().min(2, 'Enter your full name.').max(120),
  stageName: z.string().trim().min(2, 'Enter your artist / stage name.').max(120),
  email: z.string().email('Enter a valid email address.'),
  password: z.string().min(6, 'Password must be at least 6 characters.').max(128),
});

app.post(
  '/api/auth/register',
  asyncRoute(async (req, res) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Please check your details.' });
      return;
    }
    const email = parsed.data.email.trim().toLowerCase();
    const db = await readFreshDb();
    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      res.status(409).json({ error: 'An account with that email already exists.' });
      return;
    }
    if (!isEmailConfigured()) {
      res.status(503).json({
        error: 'Email verification service is not configured on this server.',
      });
      return;
    }
    const resendKey = `register:${email}`;
    const nextAllowed = otpResendWindow.get(resendKey) ?? 0;
    if (Date.now() < nextAllowed) {
      const waitSec = Math.ceil((nextAllowed - Date.now()) / 1000);
      res.status(429).json({ error: `Please wait ${waitSec}s before requesting another OTP.` });
      return;
    }

    const challenge = createOtpChallenge({
      purpose: 'register',
      email,
      name: parsed.data.name,
      stageName: parsed.data.stageName,
      passwordHash: hashPassword(parsed.data.password),
    });
    const sent = await sendVerificationOtpEmail({
      purpose: 'register',
      to: email,
      name: parsed.data.stageName || parsed.data.name,
      otp: challenge.otp,
      expiresMinutes: 10,
    });
    if (!sent) {
      otpChallengeTracker.delete(challenge.cid);
      otpResendWindow.delete(resendKey);
      res.status(502).json({
        error: `Could not send verification OTP to ${challenge.maskedEmail}. Check your email address and try again.`,
      });
      return;
    }

    res.json({
      otpRequired: true,
      challengeToken: challenge.challengeToken,
      maskedEmail: challenge.maskedEmail,
      expiresInSeconds: challenge.expiresInSeconds,
      resendCooldownSeconds: challenge.resendCooldownSeconds,
    });
  }),
);

const registerVerifyOtpSchema = z.object({
  challengeToken: z.string().min(20, 'Verification session expired. Please submit your details again.').max(2500),
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit verification OTP sent to your email.'),
});

app.post(
  '/api/auth/register/verify-otp',
  asyncRoute(async (req, res) => {
    const parsed = registerVerifyOtpSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid OTP input.' });
      return;
    }
    const payload = verifyOtpChallengeToken(parsed.data.challengeToken, 'register');
    if (!payload) {
      res.status(401).json({
        error: 'OTP expired or invalid. Please submit your application details again.',
      });
      return;
    }
    const tracker = otpChallengeTracker.get(payload.cid) ?? {
      attempts: 0,
      consumed: false,
      exp: payload.exp,
    };
    if (tracker.consumed) {
      res.status(401).json({ error: 'This OTP has already been used.' });
      return;
    }
    if (tracker.attempts >= OTP_MAX_ATTEMPTS) {
      res.status(429).json({
        error: 'Too many incorrect OTP attempts. Please start your application again.',
      });
      return;
    }

    const expectedBuf = Buffer.from(payload.otpHash, 'hex');
    const actualBuf = Buffer.from(
      hashOtp('register', payload.cid, payload.email, parsed.data.otp),
      'hex',
    );
    const isMatch =
      expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);

    if (!isMatch) {
      tracker.attempts += 1;
      otpChallengeTracker.set(payload.cid, tracker);
      const remaining = Math.max(0, OTP_MAX_ATTEMPTS - tracker.attempts);
      res.status(401).json({
        error:
          remaining > 0
            ? `Incorrect OTP code. ${remaining} attempt${remaining === 1 ? '' : 's'} left.`
            : 'Too many incorrect OTP attempts. Please start your application again.',
      });
      return;
    }

    const db = await readFreshDb();
    if (db.users.some((u) => u.email.toLowerCase() === payload.email)) {
      tracker.consumed = true;
      otpChallengeTracker.set(payload.cid, tracker);
      res.status(409).json({ error: 'An account with that email already exists.' });
      return;
    }

    tracker.consumed = true;
    otpChallengeTracker.set(payload.cid, tracker);

    const today = new Date();
    const nextYear = new Date(today);
    nextYear.setFullYear(today.getFullYear() + 1);
    const newUser: StoredUser = {
      id: makeId('usr'),
      email: payload.email,
      name: payload.name,
      stageName: payload.stageName,
      role: 'artist',
      plan: 'Free',
      status: 'pending',
      planStartDate: today.toISOString().slice(0, 10),
      planEndDate: nextYear.toISOString().slice(0, 10),
      authorizedCLines: [],
      authorizedPLines: [],
      payoutDetails: {
        preferredMethod: 'UPI',
        upiId: '',
        bankName: '',
        accountNumber: '',
        ifscCode: '',
        accountHolderName: payload.name,
      },
      createdAt: today.toISOString(),
      passwordHash: payload.passwordHash,
    };
    db.users.push(newUser);
    await commitDb(db, ['users']);

    await notifyNewArtistApplication({
      id: newUser.id,
      name: newUser.name,
      stageName: newUser.stageName,
      email: newUser.email,
      createdAt: newUser.createdAt,
    });

    res.status(201).json({
      pendingApproval: true,
      message:
        'Email verified & application submitted! Your account is pending admin approval. You can sign in once approved.',
    });
  }),
);

const resendChallengeSchema = z.object({
  challengeToken: z.string().min(20, 'Verification session expired.').max(2500),
});

app.post(
  '/api/auth/register/resend-otp',
  asyncRoute(async (req, res) => {
    const parsed = resendChallengeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Verification session expired.' });
      return;
    }
    const payload = verifyOtpChallengeToken(parsed.data.challengeToken, 'register');
    if (!payload) {
      res.status(401).json({ error: 'Verification session expired. Please submit your application again.' });
      return;
    }
    const existingTracker = otpChallengeTracker.get(payload.cid);
    if (existingTracker?.consumed) {
      res.status(401).json({ error: 'This verification session has expired.' });
      return;
    }
    const resendKey = `register:${payload.email}`;
    const now = Date.now();
    const nextAllowed = Math.max(
      payload.iat + OTP_RESEND_COOLDOWN_MS,
      otpResendWindow.get(resendKey) ?? 0,
    );
    if (now < nextAllowed) {
      const waitSec = Math.ceil((nextAllowed - now) / 1000);
      res.status(429).json({ error: `Please wait ${waitSec}s before requesting a new OTP.` });
      return;
    }
    if (!isEmailConfigured()) {
      res.status(503).json({ error: 'Email verification service is not configured on this server.' });
      return;
    }

    const nextChallenge = createOtpChallenge({
      purpose: 'register',
      email: payload.email,
      name: payload.name,
      stageName: payload.stageName,
      passwordHash: payload.passwordHash,
    });
    const sent = await sendVerificationOtpEmail({
      purpose: 'register',
      to: payload.email,
      name: payload.stageName || payload.name,
      otp: nextChallenge.otp,
      expiresMinutes: 10,
    });
    if (!sent) {
      otpChallengeTracker.delete(nextChallenge.cid);
      otpResendWindow.delete(resendKey);
      res.status(502).json({
        error: `Could not resend OTP to ${nextChallenge.maskedEmail}. Please try again.`,
      });
      return;
    }

    otpChallengeTracker.set(payload.cid, {
      attempts: existingTracker?.attempts ?? 0,
      consumed: true,
      exp: payload.exp,
    });

    res.json({
      otpRequired: true,
      challengeToken: nextChallenge.challengeToken,
      maskedEmail: nextChallenge.maskedEmail,
      expiresInSeconds: nextChallenge.expiresInSeconds,
      resendCooldownSeconds: nextChallenge.resendCooldownSeconds,
    });
  }),
);

const forgotPasswordSchema = z.object({
  email: flexibleEmail,
});

app.post(
  '/api/auth/forgot-password',
  asyncRoute(async (req, res) => {
    const parsed = forgotPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Enter a valid email address.' });
      return;
    }
    const email = parsed.data.email.trim().toLowerCase();
    if (!isEmailConfigured()) {
      res.status(503).json({
        error: 'Email verification service is not configured on this server.',
      });
      return;
    }

    const resendKey = `forgot-password:${email}`;
    const nextAllowed = otpResendWindow.get(resendKey) ?? 0;
    if (Date.now() < nextAllowed) {
      const waitSec = Math.ceil((nextAllowed - Date.now()) / 1000);
      res.status(429).json({ error: `Please wait ${waitSec}s before requesting another OTP.` });
      return;
    }

    const db = await readFreshDb();
    const user = db.users.find((u) => u.email.toLowerCase() === email);
    if (!user) {
      res.status(404).json({ error: 'No WAVORA LIVE account found with that email address.' });
      return;
    }

    const challenge = createOtpChallenge({
      purpose: 'forgot-password',
      uid: user.id,
      email: user.email,
    });
    const sent = await sendVerificationOtpEmail({
      purpose: 'forgot-password',
      to: user.email,
      name: user.stageName || user.name,
      otp: challenge.otp,
      expiresMinutes: 10,
    });
    if (!sent) {
      otpChallengeTracker.delete(challenge.cid);
      otpResendWindow.delete(resendKey);
      res.status(502).json({
        error: `Could not send password reset OTP to ${challenge.maskedEmail}. Please try again.`,
      });
      return;
    }

    res.json({
      otpRequired: true,
      challengeToken: challenge.challengeToken,
      maskedEmail: challenge.maskedEmail,
      expiresInSeconds: challenge.expiresInSeconds,
      resendCooldownSeconds: challenge.resendCooldownSeconds,
    });
  }),
);

app.post(
  '/api/auth/forgot-password/resend-otp',
  asyncRoute(async (req, res) => {
    const parsed = resendChallengeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Verification session expired.' });
      return;
    }
    const payload = verifyOtpChallengeToken(parsed.data.challengeToken, 'forgot-password');
    if (!payload) {
      res.status(401).json({ error: 'Reset session expired. Please request a new OTP.' });
      return;
    }
    const existingTracker = otpChallengeTracker.get(payload.cid);
    if (existingTracker?.consumed) {
      res.status(401).json({ error: 'This reset session has expired.' });
      return;
    }
    const resendKey = `forgot-password:${payload.email}`;
    const now = Date.now();
    const nextAllowed = Math.max(
      payload.iat + OTP_RESEND_COOLDOWN_MS,
      otpResendWindow.get(resendKey) ?? 0,
    );
    if (now < nextAllowed) {
      const waitSec = Math.ceil((nextAllowed - now) / 1000);
      res.status(429).json({ error: `Please wait ${waitSec}s before requesting a new OTP.` });
      return;
    }
    if (!isEmailConfigured()) {
      res.status(503).json({ error: 'Email verification service is not configured on this server.' });
      return;
    }

    const db = await readFreshDb();
    const user = db.users.find((u) => u.id === payload.uid);
    if (!user) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }

    const nextChallenge = createOtpChallenge({
      purpose: 'forgot-password',
      uid: user.id,
      email: user.email,
    });
    const sent = await sendVerificationOtpEmail({
      purpose: 'forgot-password',
      to: user.email,
      name: user.stageName || user.name,
      otp: nextChallenge.otp,
      expiresMinutes: 10,
    });
    if (!sent) {
      otpChallengeTracker.delete(nextChallenge.cid);
      otpResendWindow.delete(resendKey);
      res.status(502).json({
        error: `Could not resend OTP to ${nextChallenge.maskedEmail}. Please try again.`,
      });
      return;
    }

    otpChallengeTracker.set(payload.cid, {
      attempts: existingTracker?.attempts ?? 0,
      consumed: true,
      exp: payload.exp,
    });

    res.json({
      otpRequired: true,
      challengeToken: nextChallenge.challengeToken,
      maskedEmail: nextChallenge.maskedEmail,
      expiresInSeconds: nextChallenge.expiresInSeconds,
      resendCooldownSeconds: nextChallenge.resendCooldownSeconds,
    });
  }),
);

const forgotPasswordVerifySchema = z.object({
  challengeToken: z.string().min(20, 'Reset session expired. Request a new OTP.').max(2500),
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Enter the 6-digit reset OTP sent to your email.'),
  newPassword: z.string().min(6, 'New password must be at least 6 characters.').max(128),
});

app.post(
  '/api/auth/forgot-password/verify-reset',
  asyncRoute(async (req, res) => {
    const parsed = forgotPasswordVerifySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Check your reset details.' });
      return;
    }
    const payload = verifyOtpChallengeToken(parsed.data.challengeToken, 'forgot-password');
    if (!payload) {
      res.status(401).json({ error: 'OTP expired or invalid. Please request a new reset code.' });
      return;
    }

    const tracker = otpChallengeTracker.get(payload.cid) ?? {
      attempts: 0,
      consumed: false,
      exp: payload.exp,
    };
    if (tracker.consumed) {
      res.status(401).json({ error: 'This OTP has already been used. Request a new reset code.' });
      return;
    }
    if (tracker.attempts >= OTP_MAX_ATTEMPTS) {
      res.status(429).json({ error: 'Too many incorrect OTP attempts. Please request a new reset code.' });
      return;
    }

    const expectedBuf = Buffer.from(payload.otpHash, 'hex');
    const actualBuf = Buffer.from(
      hashOtp('forgot-password', payload.cid, payload.email, parsed.data.otp),
      'hex',
    );
    const isMatch =
      expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf);

    if (!isMatch) {
      tracker.attempts += 1;
      otpChallengeTracker.set(payload.cid, tracker);
      const remaining = Math.max(0, OTP_MAX_ATTEMPTS - tracker.attempts);
      res.status(401).json({
        error:
          remaining > 0
            ? `Incorrect OTP code. ${remaining} attempt${remaining === 1 ? '' : 's'} left.`
            : 'Too many incorrect OTP attempts. Please request a new reset code.',
      });
      return;
    }

    const db = await readFreshDb();
    const user = db.users.find((u) => u.id === payload.uid);
    if (!user) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }

    tracker.consumed = true;
    otpChallengeTracker.set(payload.cid, tracker);

    user.passwordHash = hashPassword(parsed.data.newPassword);
    await commitDb(db, ['users']);

    clearSessionCookie(req, res);
    res.json({
      ok: true,
      message: 'Password updated! You can now sign in with your new password.',
    });
  }),
);

app.post('/api/auth/logout', (req, res) => {
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.get(
  '/api/auth/me',
  asyncRoute(async (req, res) => {
    const resolved = await getBearerUser(req);
    const user = resolved?.user ?? null;
    if (!user || (user.role !== 'admin' && user.status !== 'approved')) {
      clearSessionCookie(req, res);
      res.status(200).json({ user: null });
      return;
    }
    const refreshedToken = signToken(user.id);
    setSessionCookie(req, res, refreshedToken);
    res.json({ user: sanitizeUser(user), token: refreshedToken });
  }),
);

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Enter your current password.').max(128),
  newPassword: z.string().min(6, 'New password must be at least 6 characters.').max(128),
});

app.post(
  '/api/auth/change-password',
  requireAuth,
  asyncRoute(async (req: AuthedRequest, res: Response) => {
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Check your password fields.' });
      return;
    }
    const db = req.freshDb ?? (await readFreshDb());
    const idx = db.users.findIndex((u) => u.id === req.currentUser!.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    const user = db.users[idx];
    if (!verifyPassword(parsed.data.currentPassword, user.passwordHash)) {
      res.status(400).json({ error: 'Current password is incorrect.' });
      return;
    }
    if (parsed.data.newPassword === parsed.data.currentPassword) {
      res.status(400).json({ error: 'New password must be different from your current password.' });
      return;
    }
    user.passwordHash = hashPassword(parsed.data.newPassword);
    await commitDb(db, ['users']);

    const refreshedToken = signToken(user.id);
    setSessionCookie(req, res, refreshedToken);
    res.json({ ok: true, token: refreshedToken });
  }),
);

// Scoped snapshot endpoint (respects RBAC and admin impersonation)
app.get(
  '/api/snapshot',
  requireAuth,
  asyncRoute(async (req: AuthedRequest, res: Response) => {
    const db = req.freshDb ?? (await readFreshDb());
    const me = req.currentUser!;
    const asUserId = typeof req.query.asUserId === 'string' ? req.query.asUserId : '';
    const isImpersonating = me.role === 'admin' && asUserId && asUserId !== me.id;
    const targetUser = isImpersonating
      ? db.users.find((u) => u.id === asUserId) ?? me
      : me;

    if (me.role === 'admin' && !isImpersonating) {
      res.json({
        users: db.users.map(sanitizeUser),
        releases: [...db.releases].sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)),
        artists: db.artists,
        labels: db.labels,
        statements: [...db.statements].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        payouts: [...db.payouts].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        tickets: [...db.tickets].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        oacRequests: [...db.oacRequests].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
        spotifyMappings: [...(db.spotifyMappings || [])].sort((a, b) =>
          b.createdAt.localeCompare(a.createdAt),
        ),
        broadcasts: [...db.broadcasts].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      });
      return;
    }

    // Scoped strictly to targetUser
    res.json({
      users: [sanitizeUser(targetUser)],
      releases: db.releases
        .filter((r) => r.userId === targetUser.id)
        .map((r) =>
          r.pearCoverReview
            ? { ...r, pearCoverReview: stripAdminPearFields(r.pearCoverReview) }
            : r,
        )
        .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)),
      artists: db.artists.filter((a) => a.userId === targetUser.id),
      labels: db.labels.filter((l) => l.isGlobal || l.userId === targetUser.id),
      statements: db.statements
        .filter((s) => s.userId === targetUser.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      payouts: db.payouts
        .filter((p) => p.userId === targetUser.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      tickets: db.tickets
        .filter((t) => t.userId === targetUser.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      oacRequests: db.oacRequests
        .filter((o) => o.userId === targetUser.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      spotifyMappings: (db.spotifyMappings || [])
        .filter((m) => m.userId === targetUser.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      broadcasts: db.broadcasts
        .filter((b) => b.targetUserId === null || b.targetUserId === targetUser.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    });
  }),
);

// Helper to resolve acting user for artist endpoints (supports admin impersonation)
function resolveEffectiveUser(
  req: AuthedRequest,
  db: DatabaseState,
  requestedUserId?: string,
): StoredUser {
  const me = req.currentUser!;
  if (me.role === 'admin' && requestedUserId) {
    const found = db.users.find((u) => u.id === requestedUserId);
    if (found) return found;
  }
  return me;
}

// Profile & Payout Details update
const profileUpdateSchema = z.object({
  asUserId: z.string().optional(),
  name: z.string().trim().min(1).max(120).optional(),
  stageName: z.string().trim().min(1).max(120).optional(),
  payoutDetails: z
    .object({
      preferredMethod: z.enum(['UPI', 'Bank Transfer']),
      upiId: z.string().trim().max(120),
      bankName: z.string().trim().max(120),
      accountNumber: z.string().trim().max(60),
      ifscCode: z.string().trim().max(30),
      accountHolderName: z.string().trim().max(120),
    })
    .optional(),
});

app.patch(
  '/api/profile',
  requireAuth,
  asyncRoute(async (req: AuthedRequest, res: Response) => {
    const parsed = profileUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile data.' });
      return;
    }
    const db = req.freshDb ?? (await readFreshDb());
    const effective = resolveEffectiveUser(req, db, parsed.data.asUserId);
    const idx = db.users.findIndex((u) => u.id === effective.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    if (parsed.data.name) db.users[idx].name = parsed.data.name;
    if (parsed.data.stageName) db.users[idx].stageName = parsed.data.stageName;
    if (parsed.data.payoutDetails) {
      db.users[idx].payoutDetails = parsed.data.payoutDetails;
    }
    db.users[idx].plan = db.users[idx].plan === 'Pro' ? 'Pro' : 'Free';
    await commitDb(db, ['users']);
    res.json({ user: sanitizeUser(db.users[idx]) });
  }),
);

// Releases
const trackSchema = z
  .object({
    id: z.string().optional(),
    trackName: z.string().trim().min(1, 'Track name is required.').max(200),
    mainArtist: z.string().trim().min(1, 'Track main artist is required.').max(200),
    featuredArtists: z.string().trim().max(200).default(''),
    otherArtists: z.string().trim().max(200).default(''),
    genre: z.string().trim().min(1, 'Track genre is required.').max(80),
    subGenre: z.string().trim().min(1, 'Track sub-genre is required.').max(80),
    language: z.string().trim().min(1, 'Track language is required.').max(60),
    producer: z.string().trim().min(1, 'Producer name is required.').max(160),
    lyricist: z
      .string()
      .trim()
      .min(1, 'Lyricist full name is required.')
      .max(160)
      .refine(hasFullName, 'Lyricist full name (first and last name) is required.'),
    composer: z
      .string()
      .trim()
      .min(1, 'Composer full name is required.')
      .max(160)
      .refine(hasFullName, 'Composer full name (first and last name) is required.'),
    isrc: z.string().trim().max(32).default(''),
    crbtCut: z
      .string()
      .trim()
      .regex(/^\d{2}:[0-5]\d$/, 'CRBT Cut timestamp is required in 00:00 (MM:SS) format.'),
    explicit: z.boolean().default(false),
    contentId: z.boolean().default(false),
    lyrics: z.string().max(12000).default(''),
    audioUrl: z.string().trim().max(500).default(''),
    audioFileName: z.string().max(240).default(''),
    driveLink: z.string().trim().max(500).default(''),
  })
  .superRefine((t, ctx) => {
    const hasAudio = Boolean(t.audioUrl);
    const hasDrive = Boolean(t.driveLink);
    if (!hasAudio && !hasDrive) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Track "${t.trackName || 'Untitled'}" requires an uploaded audio file or a Google Drive link.`,
        path: ['audioUrl'],
      });
    } else if (hasDrive && !/^https?:\/\//i.test(t.driveLink)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Track "${t.trackName || 'Untitled'}" Google Drive link must start with https:// or http://.`,
        path: ['driveLink'],
      });
    }
  });

const releaseSchema = z.object({
  asUserId: z.string().optional(),
  releaseName: z.string().trim().min(1, 'Release name is required.').max(200),
  releaseType: z.enum(['Single', 'EP', 'Album']),
  mainArtist: z.string().trim().min(1, 'Main artist is required.').max(200),
  featuredArtists: z.string().trim().max(200).default(''),
  otherArtists: z.string().trim().max(200).default(''),
  language: z.string().trim().min(1, 'Language is required.').max(60),
  contentType: z.enum(['Original', 'Non-Exclusive', 'Licensed', 'AI Music']),
  primaryGenre: z.string().trim().min(1, 'Primary genre is required.').max(80),
  subGenre: z.string().trim().min(1, 'Sub-genre is required.').max(80),
  labelName: z.string().trim().min(1, 'Label name is required.').max(140),
  upc: z.string().trim().max(32).default(''),
  contentId: z.boolean().default(false),
  cLine: z.string().trim().max(200).default(''),
  pLine: z.string().trim().max(200).default(''),
  releaseDate: z.string().trim().min(4, 'Target release date is required.').max(30),
  coverArtUrl: z.string().trim().min(1, '3000 × 3000 JPG cover artwork is required.').max(500),
  thumbnailUrl: z.string().trim().max(40000).optional().default(''),
  driveFileId: z.string().trim().max(200).optional().default(''),
  thumbnailFallbackUrl: z.string().trim().max(40000).optional().default(''),
  pearReviewToken: z.string().max(16000).optional().default(''),
  pitchingNote: z.string().max(2000).default(''),
  tracks: z.array(trackSchema).min(1, 'Add at least one track.').max(30),
});

app.post(
  '/api/releases',
  requireAuth,
  asyncRoute(async (req: AuthedRequest, res: Response) => {
    const parsed = releaseSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Check release details.' });
      return;
    }
    const db = req.freshDb ?? (await readFreshDb());
    const actor = resolveEffectiveUser(req, db, parsed.data.asUserId);
    if (actor.status !== 'approved' && req.currentUser!.role !== 'admin') {
      res.status(403).json({ error: 'Your account must be approved before submitting releases.' });
      return;
    }


  // Enforce Manage Artists roster for main artist & featured artists
  const isGlobalAdmin = req.currentUser!.role === 'admin' && !parsed.data.asUserId;
  const roster = isGlobalAdmin
    ? db.artists
    : db.artists.filter((a) => a.userId === actor.id);
  const allowedArtistMap = new Map<string, string>();
  for (const a of roster) {
    const trimmed = a.name.trim();
    if (trimmed && !allowedArtistMap.has(trimmed.toLowerCase())) {
      allowedArtistMap.set(trimmed.toLowerCase(), trimmed);
    }
  }
  if (allowedArtistMap.size === 0) {
    res.status(400).json({
      error: 'Add at least one artist in Manage Artists before submitting a release.',
    });
    return;
  }

  const resolveRosterList = (raw: string, excludeLower?: string): { value: string; invalid?: string } => {
    const parts = raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const resolved: string[] = [];
    const seen = new Set<string>();
    for (const part of parts) {
      const lower = part.toLowerCase();
      if (excludeLower && lower === excludeLower) continue;
      const canonical = allowedArtistMap.get(lower);
      if (!canonical) {
        return { value: '', invalid: part };
      }
      if (!seen.has(lower)) {
        seen.add(lower);
        resolved.push(canonical);
      }
    }
    return { value: resolved.join(', ') };
  };

  const releaseMainArtist = allowedArtistMap.get(parsed.data.mainArtist.trim().toLowerCase());
  if (!releaseMainArtist) {
    res.status(400).json({
      error: `"${parsed.data.mainArtist}" is not in your Manage Artists roster.`,
    });
    return;
  }
  const releaseFeatured = resolveRosterList(
    parsed.data.featuredArtists,
    releaseMainArtist.toLowerCase(),
  );
  if (releaseFeatured.invalid) {
    res.status(400).json({
      error: `Featured artist "${releaseFeatured.invalid}" is not in your Manage Artists roster.`,
    });
    return;
  }

  const now = new Date().toISOString();
  const tracks: TrackItem[] = [];
  for (const t of parsed.data.tracks) {
    const rawTrackMain = t.mainArtist.trim() || releaseMainArtist;
    const trackMainArtist = allowedArtistMap.get(rawTrackMain.toLowerCase());
    if (!trackMainArtist) {
      res.status(400).json({
        error: `Track artist "${rawTrackMain}" is not in your Manage Artists roster.`,
      });
      return;
    }
    const trackFeatured = resolveRosterList(
      t.featuredArtists,
      trackMainArtist.toLowerCase(),
    );
    if (trackFeatured.invalid) {
      res.status(400).json({
        error: `Track featured artist "${trackFeatured.invalid}" is not in your Manage Artists roster.`,
      });
      return;
    }
    tracks.push({
      ...t,
      mainArtist: trackMainArtist,
      featuredArtists: trackFeatured.value,
      id: makeId('trk'),
      isrc: t.isrc.trim().toUpperCase(),
      crbtCut: t.crbtCut.trim(),
    });
  }

  // Enforce locked label (Damn Studios or admin-assigned labels only)
  const allowedLabels = db.labels.filter(
    (l) => l.isGlobal || l.userId === actor.id,
  );
  const requestedLabel = parsed.data.labelName.trim();
  const matchedLabel = allowedLabels.find(
    (l) => l.name.toLowerCase() === requestedLabel.toLowerCase(),
  );
  const finalLabelName = matchedLabel ? matchedLabel.name : 'Damn Studios';

  const copyrightYear = new Date().getFullYear();
  const lockedCLine = `© ${copyrightYear} ${finalLabelName}`;
  const lockedPLine = `℗ ${copyrightYear} ${finalLabelName}`;

  const verifiedPear = parsed.data.pearReviewToken
    ? verifyPearReviewToken(parsed.data.pearReviewToken)
    : undefined;
  const verifiedPearReview = verifiedPear?.review;
  if (!verifiedPear || !verifiedPearReview) {
    res.status(400).json({
      error: 'Pear cover art verification is required. Please upload your cover art in Step 2 so Pear can verify it.',
    });
    return;
  }
  const expectedMetaKey = normalizePearMetaKey(
    parsed.data.releaseName,
    releaseMainArtist,
    releaseFeatured.value,
  );
  if (verifiedPear.metaKey && verifiedPear.metaKey !== expectedMetaKey) {
    res.status(400).json({
      error:
        'Song title or artist name changed after Pear verified your cover art. Please re-verify your cover art in Step 2.',
    });
    return;
  }
  if (!verifiedPearReview.approved) {
    res.status(400).json({
      error:
        verifiedPearReview.reasons[0] ||
        'Cover art failed Pear review. Please upload a compliant cover art.',
    });
    return;
  }

  const record: ReleaseRecord = {
    id: makeId('rel'),
    userId: actor.id,
    artistEmail: actor.email,
    releaseName: parsed.data.releaseName,
    releaseType: parsed.data.releaseType,
    mainArtist: releaseMainArtist,
    featuredArtists: releaseFeatured.value,
    otherArtists: parsed.data.otherArtists,
    language: parsed.data.language,
    contentType: parsed.data.contentType,
    primaryGenre: parsed.data.primaryGenre,
    subGenre: parsed.data.subGenre,
    labelName: finalLabelName,
    upc: parsed.data.upc,
    contentId: parsed.data.contentId,
    cLine: lockedCLine,
    pLine: lockedPLine,
    releaseDate: parsed.data.releaseDate,
    coverArtUrl: parsed.data.coverArtUrl || '',
    thumbnailUrl: parsed.data.thumbnailUrl || undefined,
    driveFileId: parsed.data.driveFileId || undefined,
    thumbnailFallbackUrl: parsed.data.thumbnailFallbackUrl || undefined,
    pearCoverReview: verifiedPearReview || undefined,
    pitchingNote: parsed.data.pitchingNote,
    tracks,
    status: 'Submitted',
    reviewerFeedback: '',
    submittedAt: now,
    updatedAt: now,
  };
  db.releases.unshift(record);
    await commitDb(db, ['releases']);
    await notifyReleaseSubmitted(record, actor.stageName || actor.name, actor.plan);
    const responseRelease =
      req.currentUser!.role === 'admin' && !parsed.data.asUserId
        ? record
        : {
            ...record,
            pearCoverReview: stripAdminPearFields(record.pearCoverReview),
          };
    res.status(201).json({ release: responseRelease });
  }),
);

app.put(
  '/api/releases/:id',
  requireAuth,
  asyncRoute(async (req: AuthedRequest, res: Response) => {
    const parsed = releaseSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Check release details.' });
      return;
    }
    const db = req.freshDb ?? (await readFreshDb());
    const idx = db.releases.findIndex((r) => r.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Release not found.' });
      return;
    }
    const existing = db.releases[idx];
    const actor = resolveEffectiveUser(req, db, parsed.data.asUserId);
    const isGlobalAdmin = req.currentUser!.role === 'admin' && !parsed.data.asUserId;
    if (!isGlobalAdmin && existing.userId !== actor.id) {
      res.status(403).json({ error: 'Not authorized to edit this release.' });
      return;
    }
    if (actor.status !== 'approved' && req.currentUser!.role !== 'admin') {
      res.status(403).json({ error: 'Your account must be approved before resubmitting releases.' });
      return;
    }
    if (existing.status !== 'Rejected') {
      res.status(400).json({ error: 'Only rejected releases can be edited and resubmitted.' });
      return;
    }

    const owner = db.users.find((u) => u.id === existing.userId) || actor;
    const roster = isGlobalAdmin
      ? db.artists
      : db.artists.filter((a) => a.userId === owner.id);
    const allowedArtistMap = new Map<string, string>();
    for (const a of roster) {
      const trimmed = a.name.trim();
      if (trimmed && !allowedArtistMap.has(trimmed.toLowerCase())) {
        allowedArtistMap.set(trimmed.toLowerCase(), trimmed);
      }
    }
    if (allowedArtistMap.size === 0) {
      res.status(400).json({
        error: 'Add at least one artist in Manage Artists before resubmitting a release.',
      });
      return;
    }

    const resolveRosterList = (raw: string, excludeLower?: string): { value: string; invalid?: string } => {
      const parts = raw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const resolved: string[] = [];
      const seen = new Set<string>();
      for (const part of parts) {
        const lower = part.toLowerCase();
        if (excludeLower && lower === excludeLower) continue;
        const canonical = allowedArtistMap.get(lower);
        if (!canonical) {
          return { value: '', invalid: part };
        }
        if (!seen.has(lower)) {
          seen.add(lower);
          resolved.push(canonical);
        }
      }
      return { value: resolved.join(', ') };
    };

    const releaseMainArtist = allowedArtistMap.get(parsed.data.mainArtist.trim().toLowerCase());
    if (!releaseMainArtist) {
      res.status(400).json({
        error: `"${parsed.data.mainArtist}" is not in your Manage Artists roster.`,
      });
      return;
    }
    const releaseFeatured = resolveRosterList(
      parsed.data.featuredArtists,
      releaseMainArtist.toLowerCase(),
    );
    if (releaseFeatured.invalid) {
      res.status(400).json({
        error: `Featured artist "${releaseFeatured.invalid}" is not in your Manage Artists roster.`,
      });
      return;
    }

    const existingTrackIds = new Set(existing.tracks.map((t) => t.id));
    const tracks: TrackItem[] = [];
    for (const t of parsed.data.tracks) {
      const rawTrackMain = t.mainArtist.trim() || releaseMainArtist;
      const trackMainArtist = allowedArtistMap.get(rawTrackMain.toLowerCase());
      if (!trackMainArtist) {
        res.status(400).json({
          error: `Track artist "${rawTrackMain}" is not in your Manage Artists roster.`,
        });
        return;
      }
      const trackFeatured = resolveRosterList(
        t.featuredArtists,
        trackMainArtist.toLowerCase(),
      );
      if (trackFeatured.invalid) {
        res.status(400).json({
          error: `Track featured artist "${trackFeatured.invalid}" is not in your Manage Artists roster.`,
        });
        return;
      }
      const trimmedId = (t.id || '').trim();
      tracks.push({
        ...t,
        id: trimmedId && existingTrackIds.has(trimmedId) ? trimmedId : makeId('trk'),
        mainArtist: trackMainArtist,
        featuredArtists: trackFeatured.value,
        isrc: t.isrc.trim().toUpperCase(),
        crbtCut: t.crbtCut.trim(),
      });
    }

    const allowedLabels = db.labels.filter(
      (l) => l.isGlobal || l.userId === owner.id,
    );
    const requestedLabel = parsed.data.labelName.trim();
    const matchedLabel = allowedLabels.find(
      (l) => l.name.toLowerCase() === requestedLabel.toLowerCase(),
    );
    const finalLabelName = matchedLabel ? matchedLabel.name : 'Damn Studios';

    const copyrightYear = new Date().getFullYear();
    const lockedCLine = `© ${copyrightYear} ${finalLabelName}`;
    const lockedPLine = `℗ ${copyrightYear} ${finalLabelName}`;

    const expectedMetaKey = normalizePearMetaKey(
      parsed.data.releaseName,
      releaseMainArtist,
      releaseFeatured.value,
    );
    const previousMetaKey = normalizePearMetaKey(
      existing.releaseName,
      existing.mainArtist,
      existing.featuredArtists,
    );
    const coverChanged =
      parsed.data.coverArtUrl.trim() !== (existing.coverArtUrl || '').trim();

    let finalPearReview = existing.pearCoverReview;
    if (parsed.data.pearReviewToken) {
      const verifiedPear = verifyPearReviewToken(parsed.data.pearReviewToken);
      const verifiedPearReview = verifiedPear?.review;
      if (!verifiedPear || !verifiedPearReview) {
        res.status(400).json({
          error: 'Pear cover art verification expired or invalid. Please re-verify your cover art in Step 2.',
        });
        return;
      }
      if (verifiedPear.metaKey && verifiedPear.metaKey !== expectedMetaKey) {
        res.status(400).json({
          error: 'Song title or artist name changed after Pear verified your cover art. Please re-verify your cover art in Step 2.',
        });
        return;
      }
      if (!verifiedPearReview.approved) {
        res.status(400).json({
          error:
            verifiedPearReview.reasons[0] ||
            'Cover art failed Pear review. Please upload a compliant cover art.',
        });
        return;
      }
      finalPearReview = verifiedPearReview;
    } else if (
      coverChanged ||
      !existing.pearCoverReview?.approved ||
      previousMetaKey !== expectedMetaKey
    ) {
      res.status(400).json({
        error:
          'Pear cover art verification is required after updating cover art or song/artist names. Please re-verify in Step 2.',
      });
      return;
    }

    const now = new Date().toISOString();
    const updatedRecord: ReleaseRecord = {
      id: existing.id,
      userId: existing.userId,
      artistEmail: owner.email || existing.artistEmail,
      releaseName: parsed.data.releaseName,
      releaseType: parsed.data.releaseType,
      mainArtist: releaseMainArtist,
      featuredArtists: releaseFeatured.value,
      otherArtists: parsed.data.otherArtists,
      language: parsed.data.language,
      contentType: parsed.data.contentType,
      primaryGenre: parsed.data.primaryGenre,
      subGenre: parsed.data.subGenre,
      labelName: finalLabelName,
      upc: parsed.data.upc,
      contentId: parsed.data.contentId,
      cLine: lockedCLine,
      pLine: lockedPLine,
      releaseDate: parsed.data.releaseDate,
      coverArtUrl: parsed.data.coverArtUrl || '',
      thumbnailUrl: coverChanged
        ? parsed.data.thumbnailUrl || undefined
        : parsed.data.thumbnailUrl || existing.thumbnailUrl,
      driveFileId: coverChanged
        ? parsed.data.driveFileId || undefined
        : parsed.data.driveFileId || existing.driveFileId,
      thumbnailFallbackUrl: coverChanged
        ? parsed.data.thumbnailFallbackUrl || undefined
        : parsed.data.thumbnailFallbackUrl || existing.thumbnailFallbackUrl,
      pearCoverReview: finalPearReview || undefined,
      pitchingNote: parsed.data.pitchingNote,
      tracks,
      status: 'Submitted',
      resubmitted: true,
      resubmittedAt: now,
      reviewerFeedback: '',
      submittedAt: existing.submittedAt || now,
      updatedAt: now,
    };

    db.releases.splice(idx, 1);
    db.releases.unshift(updatedRecord);
    await commitDb(db, ['releases']);
    await notifyReleaseSubmitted(updatedRecord, owner.stageName || owner.name, owner.plan);
    const responseRelease =
      req.currentUser!.role === 'admin' && !parsed.data.asUserId
        ? updatedRecord
        : {
            ...updatedRecord,
            pearCoverReview: stripAdminPearFields(updatedRecord.pearCoverReview),
          };
    res.json({ release: responseRelease });
  }),
);

const thumbnailUpdateSchema = z.object({
  thumbnailUrl: z.string().trim().max(40000).optional(),
  driveFileId: z.string().trim().max(200).optional(),
  thumbnailFallbackUrl: z.string().trim().max(40000).optional(),
});

app.patch(
  '/api/releases/:id/thumbnail',
  requireAuth,
  asyncRoute(async (req: AuthedRequest, res: Response) => {
    const parsed = thumbnailUpdateSchema.safeParse(req.body || {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid thumbnail data.' });
      return;
    }
    const db = req.freshDb ?? (await readFreshDb());
    const release = db.releases.find((r) => r.id === req.params.id);
    if (!release) {
      res.status(404).json({ error: 'Release not found.' });
      return;
    }
    const current = req.currentUser;
    if (!current || (current.role !== 'admin' && release.userId !== current.id)) {
      res.status(403).json({ error: 'Not authorized to update this release thumbnail.' });
      return;
    }
    if (typeof parsed.data.thumbnailUrl === 'string' && parsed.data.thumbnailUrl) {
      release.thumbnailUrl = parsed.data.thumbnailUrl;
    }
    if (typeof parsed.data.driveFileId === 'string' && parsed.data.driveFileId) {
      release.driveFileId = parsed.data.driveFileId;
    }
    if (typeof parsed.data.thumbnailFallbackUrl === 'string' && parsed.data.thumbnailFallbackUrl) {
      release.thumbnailFallbackUrl = parsed.data.thumbnailFallbackUrl;
    }
    release.updatedAt = new Date().toISOString();
    await commitDb(db, ['releases']);
    res.json({ ok: true, release });
  }),
);

// SSRF-safe admin proxy to fetch existing cover artwork bytes for client-side tiny thumbnail generation
app.get(
  '/api/admin/proxy-image',
  requireAdmin,
  asyncRoute(async (req: AuthedRequest, res: Response) => {
    const rawUrl = String(req.query.url || '').trim();
    if (!rawUrl) {
      res.status(400).json({ error: 'Missing image url parameter.' });
      return;
    }

    const db = req.freshDb ?? (await readFreshDb());

    // Handle local/R2/Supabase /api/files/:id uploads (relative or absolute same-origin URL)
    const apiFileMatch = rawUrl.match(/\/api\/files\/([^/?#]+)/);
    if (apiFileMatch && apiFileMatch[1]) {
      const meta = db.files.find((f) => f.id === apiFileMatch[1]);
      if (!meta) {
        res.status(404).json({ error: 'Artwork file not found.' });
        return;
      }
      if (meta.publicUrl && /^https?:\/\//i.test(meta.publicUrl)) {
        const upstream = await fetch(meta.publicUrl);
        if (!upstream.ok) {
          res.status(upstream.status).json({ error: 'Could not read artwork from storage URL.' });
          return;
        }
        const buf = Buffer.from(await upstream.arrayBuffer());
        res.setHeader('Content-Type', upstream.headers.get('content-type') || meta.mimeType || 'image/jpeg');
        res.setHeader('Cache-Control', 'private, max-age=300');
        res.send(buf);
        return;
      }
      if (meta.provider === 'r2') {
        const signed = await getR2SignedDownloadUrl(meta.diskName);
        const upstream = await fetch(signed);
        if (!upstream.ok) {
          res.status(upstream.status).json({ error: 'Could not read artwork from Cloudflare R2.' });
          return;
        }
        const buf = Buffer.from(await upstream.arrayBuffer());
        res.setHeader('Content-Type', upstream.headers.get('content-type') || meta.mimeType || 'image/jpeg');
        res.setHeader('Cache-Control', 'private, max-age=300');
        res.send(buf);
        return;
      }
      if (meta.provider === 'supabase') {
        const signed = await getSupabaseSignedDownloadUrl(meta.diskName);
        const upstream = await fetch(signed);
        if (!upstream.ok) {
          res.status(upstream.status).json({ error: 'Could not read artwork from Supabase Storage.' });
          return;
        }
        const buf = Buffer.from(await upstream.arrayBuffer());
        res.setHeader('Content-Type', upstream.headers.get('content-type') || meta.mimeType || 'image/jpeg');
        res.setHeader('Cache-Control', 'private, max-age=300');
        res.send(buf);
        return;
      }
      const baseDir = path.resolve(UPLOADS_DIR);
      const safePath = path.resolve(baseDir, path.basename(meta.diskName));
      if (!safePath.startsWith(baseDir + path.sep) || !fs.existsSync(safePath)) {
        res.status(404).json({ error: 'Local artwork file missing.' });
        return;
      }
      res.setHeader('Content-Type', meta.mimeType || 'image/jpeg');
      res.sendFile(safePath);
      return;
    }

    // Handle bundled /assets/... static artwork safely (strictly confined to public/assets)
    let normalizedPath = rawUrl;
    try {
      if (/^https?:\/\//i.test(rawUrl)) {
        const candidate = new URL(rawUrl);
        if (candidate.pathname.startsWith('/assets/')) {
          normalizedPath = candidate.pathname;
        }
      }
    } catch {
      // ignore URL parse
    }
    if (normalizedPath.startsWith('/assets/')) {
      const assetsBaseDir = path.resolve(process.cwd(), 'public', 'assets');
      const relativeSubPath = decodeURIComponent(normalizedPath.split('?')[0].split('#')[0]).replace(/^\/assets\/+/, '');
      const safeAssetPath = path.resolve(assetsBaseDir, relativeSubPath);
      if (safeAssetPath.startsWith(assetsBaseDir + path.sep) && fs.existsSync(safeAssetPath)) {
        const ext = path.extname(safeAssetPath).toLowerCase();
        const mime =
          ext === '.png'
            ? 'image/png'
            : ext === '.webp'
              ? 'image/webp'
              : 'image/jpeg';
        res.setHeader('Content-Type', mime);
        res.setHeader('Cache-Control', 'private, max-age=300');
        res.sendFile(safeAssetPath);
        return;
      }
      res.status(404).json({ error: 'Local asset artwork not found.' });
      return;
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(rawUrl);
    } catch {
      res.status(400).json({ error: 'Invalid artwork URL.' });
      return;
    }
    if (parsedUrl.protocol !== 'https:') {
      res.status(400).json({ error: 'Only HTTPS artwork URLs can be proxied.' });
      return;
    }

    const allowedOrigins = new Set(getAllowedStorageOrigins());
    for (const fileMeta of db.files) {
      if (fileMeta.publicUrl) {
        try {
          allowedOrigins.add(new URL(fileMeta.publicUrl).origin);
        } catch {
          // ignore invalid publicUrl
        }
      }
    }
    const isAllowedOrigin = allowedOrigins.has(parsedUrl.origin);
    if (!isAllowedOrigin) {
      res.status(403).json({ error: 'Artwork URL origin is not an authorized storage host.' });
      return;
    }

    const upstream = await fetch(parsedUrl.toString());
    if (!upstream.ok) {
      res.status(upstream.status).json({ error: 'Artwork could not be fetched from storage.' });
      return;
    }
    const contentType = upstream.headers.get('content-type') || 'image/jpeg';
    if (!contentType.toLowerCase().startsWith('image/')) {
      res.status(400).json({ error: 'Target URL is not an image.' });
      return;
    }
    const buf = Buffer.from(await upstream.arrayBuffer());
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(buf);
  }),
);

// Artists
const artistSchema = z.object({
  asUserId: z.string().optional(),
  name: z.string().trim().min(1, 'Artist name is required.').max(140),
  spotifyUrl: z.string().trim().max(300).default(''),
  appleMusicUrl: z.string().trim().max(300).default(''),
  instagramUrl: z.string().trim().max(300).default(''),
  defaultCLine: z.string().trim().max(200).default(''),
  defaultPLine: z.string().trim().max(200).default(''),
});

app.post(
  '/api/artists',
  requireAuth,
  asyncRoute(async (req: AuthedRequest, res: Response) => {
    const parsed = artistSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid artist details.' });
      return;
    }
    const db = req.freshDb ?? (await readFreshDb());
    const actor = resolveEffectiveUser(req, db, parsed.data.asUserId);
    const record: ArtistProfile = {
      id: makeId('art'),
      userId: actor.id,
      name: parsed.data.name,
      spotifyUrl: parsed.data.spotifyUrl,
      appleMusicUrl: parsed.data.appleMusicUrl,
      instagramUrl: parsed.data.instagramUrl,
      defaultCLine: parsed.data.defaultCLine,
      defaultPLine: parsed.data.defaultPLine,
      createdAt: new Date().toISOString(),
    };
    db.artists.unshift(record);
    await commitDb(db, ['artists']);
    res.status(201).json({ artist: record });
  }),
);

app.patch(
  '/api/artists/:id',
  requireAuth,
  asyncRoute(async (req: AuthedRequest, res: Response) => {
    const parsed = artistSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid artist details.' });
      return;
    }
    const db = req.freshDb ?? (await readFreshDb());
    const idx = db.artists.findIndex((a) => a.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Artist profile not found.' });
      return;
    }
    const me = req.currentUser!;
    if (db.artists[idx].userId !== me.id && me.role !== 'admin') {
      res.status(403).json({ error: 'You cannot edit this artist profile.' });
      return;
    }
    db.artists[idx] = {
      ...db.artists[idx],
      name: parsed.data.name,
      spotifyUrl: parsed.data.spotifyUrl,
      appleMusicUrl: parsed.data.appleMusicUrl,
      instagramUrl: parsed.data.instagramUrl,
      defaultCLine: parsed.data.defaultCLine,
      defaultPLine: parsed.data.defaultPLine,
    };
    await commitDb(db, ['artists']);
    res.json({ artist: db.artists[idx] });
  }),
);

app.delete(
  '/api/artists/:id',
  requireAuth,
  asyncRoute(async (req: AuthedRequest, res: Response) => {
    const db = req.freshDb ?? (await readFreshDb());
    const found = db.artists.find((a) => a.id === req.params.id);
    if (!found) {
      res.status(404).json({ error: 'Artist profile not found.' });
      return;
    }
    const me = req.currentUser!;
    if (found.userId !== me.id && me.role !== 'admin') {
      res.status(403).json({ error: 'Permission denied.' });
      return;
    }
    if (isSupabaseConfigured()) {
      await deleteRowFromSupabase('wavora_artists', req.params.id);
    }
    db.artists = db.artists.filter((a) => a.id !== req.params.id);
    saveLocalSnapshot(db);
    res.json({ ok: true });
  }),
);

// Labels (Admin-managed only; artists cannot add or delete labels)
const labelSchema = z.object({
  userId: z.string().nullable().optional(),
  name: z.string().trim().min(2, 'Label name is required.').max(140),
  ownerName: z.string().trim().max(140).optional(),
  isGlobal: z.boolean().optional(),
});

app.post(
  '/api/labels',
  requireAdmin,
  asyncRoute(async (req: AuthedRequest, res: Response) => {
    const parsed = labelSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid label name.' });
      return;
    }
    const db = req.freshDb ?? (await readFreshDb());
    const isGlobal = parsed.data.isGlobal !== false;
    const targetUser = !isGlobal && parsed.data.userId
      ? db.users.find((u) => u.id === parsed.data.userId)
      : undefined;
    const record: LabelRecord = {
      id: makeId('lbl'),
      userId: isGlobal ? null : (targetUser?.id || null),
      name: parsed.data.name,
      ownerName: parsed.data.ownerName || (isGlobal ? 'Damn Studios' : (targetUser?.stageName || 'Admin Assigned')),
      isGlobal,
      createdAt: new Date().toISOString(),
    };
    db.labels.unshift(record);
    await commitDb(db, ['labels']);
    res.status(201).json({ label: record });
  }),
);

app.delete(
  '/api/labels/:id',
  requireAdmin,
  asyncRoute(async (req: AuthedRequest, res: Response) => {
    const db = req.freshDb ?? (await readFreshDb());
    const found = db.labels.find((l) => l.id === req.params.id);
    if (!found) {
      res.status(404).json({ error: 'Label not found.' });
      return;
    }
    if (found.name.toLowerCase() === 'damn studios') {
      res.status(400).json({ error: 'Damn Studios is the locked default label and cannot be removed.' });
      return;
    }
    if (isSupabaseConfigured()) {
      await deleteRowFromSupabase('wavora_labels', req.params.id);
    }
    db.labels = db.labels.filter((l) => l.id !== req.params.id);
    saveLocalSnapshot(db);
    res.json({ ok: true });
  }),
);

// Payout Requests
const payoutSchema = z.object({
  asUserId: z.string().optional(),
  method: z.enum(['UPI', 'Bank Transfer']),
  currency: z.enum(['INR', 'USD']),
  amount: z.number().positive('Enter an amount greater than 0.').max(10000000),
  details: z.object({
    preferredMethod: z.enum(['UPI', 'Bank Transfer']),
    upiId: z.string().trim().max(120),
    bankName: z.string().trim().max(120),
    accountNumber: z.string().trim().max(60),
    ifscCode: z.string().trim().max(30),
    accountHolderName: z.string().trim().max(120),
  }),
});

app.post(
  '/api/payouts',
  requireAuth,
  asyncRoute(async (req: AuthedRequest, res: Response) => {
    const parsed = payoutSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Check payout request details.' });
      return;
    }
    if (parsed.data.method === 'UPI' && !parsed.data.details.upiId) {
      res.status(400).json({ error: 'Enter your UPI ID for UPI withdrawals.' });
      return;
    }
    if (
      parsed.data.method === 'Bank Transfer' &&
      (!parsed.data.details.bankName || !parsed.data.details.accountNumber || !parsed.data.details.ifscCode)
    ) {
      res.status(400).json({ error: 'Enter Bank Name, Account Number, and IFSC for bank transfers.' });
      return;
    }
    const db = req.freshDb ?? (await readFreshDb());
    const actor = resolveEffectiveUser(req, db, parsed.data.asUserId);
    const now = new Date().toISOString();
    const record: PayoutRequest = {
      id: makeId('pay'),
      userId: actor.id,
      artistName: actor.stageName,
      artistEmail: actor.email,
      method: parsed.data.method,
      currency: parsed.data.currency,
      amount: Number(parsed.data.amount.toFixed(2)),
      details: parsed.data.details,
      status: 'Pending',
      adminRemark: '',
      transactionId: '',
      createdAt: now,
      updatedAt: now,
    };
    db.payouts.unshift(record);
    await commitDb(db, ['payouts']);
    res.status(201).json({ payout: record });
  }),
);

// Support Tickets
const ticketSchema = z.object({
  asUserId: z.string().optional(),
  subject: z.string().trim().min(3, 'Enter a concise subject.').max(180),
  category: z.string().trim().min(2).max(80),
  message: z.string().trim().min(5, 'Describe your request in more detail.').max(3000),
});

app.post(
  '/api/tickets',
  requireAuth,
  asyncRoute(async (req: AuthedRequest, res: Response) => {
    const parsed = ticketSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Check ticket fields.' });
      return;
    }
    const db = req.freshDb ?? (await readFreshDb());
    const actor = resolveEffectiveUser(req, db, parsed.data.asUserId);
    const now = new Date().toISOString();
    const record: SupportTicket = {
      id: makeId('tkt'),
      userId: actor.id,
      artistName: actor.stageName,
      artistEmail: actor.email,
      subject: parsed.data.subject,
      category: parsed.data.category,
      message: parsed.data.message,
      status: 'Pending',
      adminReply: '',
      createdAt: now,
      updatedAt: now,
    };
    db.tickets.unshift(record);
    await commitDb(db, ['tickets']);
    res.status(201).json({ ticket: record });
  }),
);

// OAC Requests
const oacSchema = z.object({
  asUserId: z.string().optional(),
  artistName: z.string().trim().min(1, 'Artist name is required.').max(140),
  legalName: z.string().trim().min(2, 'Full legal name is required.').max(140),
  spotifyUrl: z.string().trim().url('Enter a valid Spotify Artist URL.').max(300),
  youtubeUrl: z.string().trim().url('Enter a valid YouTube Channel URL.').max(300),
});

app.post(
  '/api/oac',
  requireAuth,
  asyncRoute(async (req: AuthedRequest, res: Response) => {
    const parsed = oacSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Check OAC URLs.' });
      return;
    }
    const db = req.freshDb ?? (await readFreshDb());
    const actor = resolveEffectiveUser(req, db, parsed.data.asUserId);
    const now = new Date().toISOString();
    const record: OACRequest = {
      id: makeId('oac'),
      userId: actor.id,
      artistName: parsed.data.artistName,
      legalName: parsed.data.legalName,
      spotifyUrl: parsed.data.spotifyUrl,
      youtubeUrl: parsed.data.youtubeUrl,
      status: 'Pending',
      adminNote: '',
      createdAt: now,
      updatedAt: now,
    };
    db.oacRequests.unshift(record);
    await commitDb(db, ['oacRequests']);
    res.status(201).json({ oacRequest: record });
  }),
);

// Spotify Profile Mapping Requests
const spotifyMappingSchema = z.object({
  asUserId: z.string().optional(),
  registeredEmail: flexibleEmail,
  songName: z.string().trim().min(1, 'Song name is required.').max(200),
  songUrl: z
    .string()
    .trim()
    .url('Enter a valid Spotify Song URL (https://...).')
    .max(400)
    .refine((val) => /^https?:\/\//i.test(val), 'Song URL must start with https:// or http://.'),
  isrc: z.string().trim().min(5, 'Valid ISRC is required.').max(32),
  spotifyArtistUrl: z
    .string()
    .trim()
    .min(2, 'Enter your Spotify Artist URL or "Create A New Artist Profile".')
    .max(400)
    .refine((val) => {
      const lower = val.toLowerCase();
      if (lower.includes('create a new artist profile')) return true;
      return /^https?:\/\/[^\s]+$/i.test(val);
    }, 'Enter a valid https:// Spotify Artist URL or write "Create A New Artist Profile".'),
  artistName: z.string().trim().min(1, 'Artist name is required.').max(160),
  termsAccepted: z.literal(true, {
    message: 'You must accept the Terms & Conditions to submit.',
  }),
});

app.post(
  '/api/spotify-mappings',
  requireAuth,
  asyncRoute(async (req: AuthedRequest, res: Response) => {
    const parsed = spotifyMappingSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message || 'Check Spotify Profile Mapping fields.',
      });
      return;
    }
    const db = req.freshDb ?? (await readFreshDb());
    const actor = resolveEffectiveUser(req, db, parsed.data.asUserId);
    const now = new Date().toISOString();
    const record: SpotifyMappingRequest = {
      id: makeId('spm'),
      userId: actor.id,
      registeredEmail: parsed.data.registeredEmail.trim().toLowerCase(),
      songName: parsed.data.songName.trim(),
      songUrl: parsed.data.songUrl.trim(),
      isrc: parsed.data.isrc.trim().toUpperCase(),
      spotifyArtistUrl: parsed.data.spotifyArtistUrl.trim(),
      artistName: parsed.data.artistName.trim(),
      termsAccepted: true,
      status: 'Pending',
      adminNote: '',
      createdAt: now,
      updatedAt: now,
    };
    if (!Array.isArray(db.spotifyMappings)) db.spotifyMappings = [];
    db.spotifyMappings.unshift(record);
    await commitDb(db, ['spotifyMappings']);
    res.status(201).json({ spotifyMapping: record });
  }),
);

// ------------------------------------------------------------
// ADMIN ENDPOINTS
// ------------------------------------------------------------
const adminReleaseDecisionSchema = z.object({
  status: z.enum(['Submitted', 'Processing', 'Approved', 'Rejected', 'Live']).optional(),
  reviewerFeedback: z.string().max(2000).optional(),
  trackIsrcs: z.record(z.string(), z.string().max(40)).optional(),
  upc: z.string().max(40).optional(),
});

app.patch(
  '/api/admin/releases/:id',
  requireAdmin,
  asyncRoute(async (req: AuthedRequest, res: Response) => {
    const parsed = adminReleaseDecisionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid release decision payload.' });
      return;
    }
    const db = req.freshDb ?? (await readFreshDb());
    const idx = db.releases.findIndex((r) => r.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Release not found.' });
      return;
    }
    const target = db.releases[idx];
    const previousStatus = target.status;
    const effectiveFeedback = (
      parsed.data.reviewerFeedback !== undefined
        ? parsed.data.reviewerFeedback
        : target.reviewerFeedback
    ).trim();

    if (parsed.data.status === 'Rejected' && effectiveFeedback.length < 3) {
      res.status(400).json({
        error: 'Please provide a rejection reason (at least 3 characters) before rejecting this release.',
      });
      return;
    }

    if (parsed.data.status) {
      target.status = parsed.data.status;
      if (parsed.data.status === 'Rejected' || parsed.data.status === 'Live') {
        target.resubmitted = false;
      }
    }
    if (parsed.data.reviewerFeedback !== undefined) {
      target.reviewerFeedback = parsed.data.reviewerFeedback.trim();
    }
    if (parsed.data.upc !== undefined) {
      target.upc = parsed.data.upc.trim();
    }
    if (parsed.data.trackIsrcs) {
      target.tracks = target.tracks.map((t) =>
        parsed.data.trackIsrcs && parsed.data.trackIsrcs[t.id] !== undefined
          ? { ...t, isrc: parsed.data.trackIsrcs[t.id].trim().toUpperCase() }
          : t,
      );
    }
    target.updatedAt = new Date().toISOString();
    await commitDb(db, ['releases']);
    if (parsed.data.status && parsed.data.status !== previousStatus) {
      await notifyReleaseStatusChanged(target, parsed.data.status);
    }
    res.json({ release: target });
  }),
);

// Admin: Permanently delete a REJECTED release (also purges cover art & audio from Cloudflare R2 and Supabase)
app.delete(
  '/api/admin/releases/:id',
  requireAdmin,
  asyncRoute(async (req: AuthedRequest, res: Response) => {
    const db = req.freshDb ?? (await readFreshDb());
    const idx = db.releases.findIndex((r) => r.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Release not found.' });
      return;
    }
    const target = db.releases[idx];
    if (target.status !== 'Rejected') {
      res.status(400).json({ error: 'Only rejected releases can be deleted.' });
      return;
    }

    const otherReleases = db.releases.filter((r) => r.id !== target.id);
    const sharedUrls = new Set<string>();
    for (const rel of otherReleases) {
      if (rel.coverArtUrl) sharedUrls.add(rel.coverArtUrl.trim());
      for (const tr of rel.tracks) {
        if (tr.audioUrl) sharedUrls.add(tr.audioUrl.trim());
      }
    }

    const candidateUrls = new Set<string>();
    if (target.coverArtUrl) candidateUrls.add(target.coverArtUrl.trim());
    for (const tr of target.tracks) {
      if (tr.audioUrl) candidateUrls.add(tr.audioUrl.trim());
    }

    const fileIdsToRemove = new Set<string>();
    const r2KeysToDelete = new Set<string>();
    const supabaseKeysToDelete = new Set<string>();
    const localFilesToDelete = new Set<string>();

    for (const rawUrl of candidateUrls) {
      if (!rawUrl || sharedUrls.has(rawUrl)) continue;
      const apiMatch = rawUrl.match(/\/api\/files\/([^/?#]+)/);
      if (apiMatch && apiMatch[1]) {
        const fileId = apiMatch[1];
        const meta = db.files.find((f) => f.id === fileId);
        if (meta) {
          fileIdsToRemove.add(meta.id);
          if (meta.provider === 'r2') {
            r2KeysToDelete.add(meta.diskName);
          } else if (meta.provider === 'supabase') {
            if (!meta.publicUrl || extractSupabaseKeyFromUrl(meta.publicUrl)) {
              supabaseKeysToDelete.add(meta.diskName);
            }
          } else {
            localFilesToDelete.add(meta.diskName);
          }
        }
        continue;
      }
      const r2Key = extractR2KeyFromUrl(rawUrl);
      if (r2Key) {
        r2KeysToDelete.add(r2Key);
        const matchingMeta = db.files.find((f) => f.diskName === r2Key && f.provider === 'r2');
        if (matchingMeta) {
          fileIdsToRemove.add(matchingMeta.id);
        }
        continue;
      }
      const sbKey = extractSupabaseKeyFromUrl(rawUrl);
      if (sbKey) {
        supabaseKeysToDelete.add(sbKey);
        const matchingMeta = db.files.find((f) => f.diskName === sbKey && f.provider === 'supabase');
        if (matchingMeta) {
          fileIdsToRemove.add(matchingMeta.id);
        }
      }
    }

    let deletedFilesCount = 0;
    for (const key of r2KeysToDelete) {
      const removed = await deleteObjectFromR2(key);
      if (removed) deletedFilesCount += 1;
    }
    for (const key of supabaseKeysToDelete) {
      const removed = await deleteObjectFromSupabaseStorage(key);
      if (removed) deletedFilesCount += 1;
    }

    for (const diskName of localFilesToDelete) {
      try {
        const baseDir = path.resolve(UPLOADS_DIR);
        const safePath = path.resolve(baseDir, path.basename(diskName));
        if (safePath.startsWith(baseDir + path.sep) && fs.existsSync(safePath)) {
          fs.unlinkSync(safePath);
          deletedFilesCount += 1;
        }
      } catch (err) {
        console.error('Local file delete error:', err instanceof Error ? err.message : err);
      }
    }

    if (isSupabaseConfigured()) {
      await Promise.all([
        deleteRowFromSupabase('wavora_releases', target.id),
        deleteRowFromSupabase('wavora_tickets', getCoverThumbCarrierId(target.id)),
        deleteRowFromSupabase('wavora_tickets', getPearCoverReviewCarrierId(target.id)),
        deleteRowFromSupabase('wavora_tickets', getReleaseResubmittedCarrierId(target.id)),
        ...Array.from(fileIdsToRemove).map((fid) => deleteRowFromSupabase('wavora_files', fid)),
      ]);
    }

    db.files = db.files.filter((f) => !fileIdsToRemove.has(f.id));
    db.releases = otherReleases;
    saveLocalSnapshot(db);

    res.json({
      ok: true,
      deletedId: target.id,
      deletedFilesCount,
    });
  }),
);

// Admin: Create pre-approved Free or Pro artist account
const adminCreateUserSchema = z.object({
  name: z.string().trim().min(2).max(120),
  stageName: z.string().trim().min(2).max(120),
  email: z.string().email(),
  password: z.string().min(6).max(128),
  plan: z.enum(['Free', 'Pro']).default('Free'),
  planStartDate: z.string().trim().min(4).max(30),
  planEndDate: z.string().trim().min(4).max(30),
  status: z.enum(['pending', 'approved', 'rejected']).default('approved'),
});

app.post(
  '/api/admin/users',
  requireAdmin,
  asyncRoute(async (req: AuthedRequest, res: Response) => {
    const parsed = adminCreateUserSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Check account fields.' });
      return;
    }
    const email = parsed.data.email.trim().toLowerCase();
    const db = req.freshDb ?? (await readFreshDb());
    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
    const newUser: StoredUser = {
      id: makeId('usr'),
      email,
      name: parsed.data.name,
      stageName: parsed.data.stageName,
      role: 'artist',
      plan: parsed.data.plan,
      status: parsed.data.status,
      planStartDate: parsed.data.planStartDate,
      planEndDate: parsed.data.planEndDate,
      authorizedCLines: [],
      authorizedPLines: [],
      payoutDetails: {
        preferredMethod: 'UPI',
        upiId: '',
        bankName: '',
        accountNumber: '',
        ifscCode: '',
        accountHolderName: parsed.data.name,
      },
      createdAt: new Date().toISOString(),
      passwordHash: hashPassword(parsed.data.password),
    };
    db.users.unshift(newUser);
    await commitDb(db, ['users']);

    if (newUser.status === 'approved' || newUser.status === 'rejected') {
      await notifyUserAccountStatusChanged(
        {
          id: newUser.id,
          name: newUser.name,
          stageName: newUser.stageName,
          email: newUser.email,
          plan: newUser.plan,
        },
        newUser.status,
        { preApproved: newUser.status === 'approved' },
      );
    }

    res.status(201).json({ user: sanitizeUser(newUser) });
  }),
);

// Admin: Update member access / plan tier / dates / C&P lines / password reset
const adminUpdateUserSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  stageName: z.string().trim().min(1).max(120).optional(),
  plan: z.enum(['Free', 'Pro']).optional(),
  status: z.enum(['pending', 'approved', 'rejected']).optional(),
  planStartDate: z.string().trim().max(30).optional(),
  planEndDate: z.string().trim().max(30).optional(),
  authorizedCLines: z.array(z.string().trim().min(1).max(200)).max(30).optional(),
  authorizedPLines: z.array(z.string().trim().min(1).max(200)).max(30).optional(),
  newPassword: z.string().min(6).max(128).optional(),
});

app.patch(
  '/api/admin/users/:id',
  requireAdmin,
  asyncRoute(async (req: AuthedRequest, res: Response) => {
    const parsed = adminUpdateUserSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid member update.' });
      return;
    }
    const db = req.freshDb ?? (await readFreshDb());
    const idx = db.users.findIndex((u) => u.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Member not found.' });
      return;
    }
    const u = db.users[idx];
    const previousStatus = u.status;
    if (parsed.data.name !== undefined) u.name = parsed.data.name;
    if (parsed.data.stageName !== undefined) u.stageName = parsed.data.stageName;
    if (parsed.data.plan !== undefined) u.plan = parsed.data.plan;
    if (parsed.data.status !== undefined) u.status = parsed.data.status;
    if (parsed.data.planStartDate !== undefined) u.planStartDate = parsed.data.planStartDate;
    if (parsed.data.planEndDate !== undefined) u.planEndDate = parsed.data.planEndDate;
    if (parsed.data.authorizedCLines !== undefined) u.authorizedCLines = parsed.data.authorizedCLines;
    if (parsed.data.authorizedPLines !== undefined) u.authorizedPLines = parsed.data.authorizedPLines;
    if (parsed.data.newPassword) u.passwordHash = hashPassword(parsed.data.newPassword);
    u.plan = u.plan === 'Pro' ? 'Pro' : 'Free';
    await commitDb(db, ['users']);

    if (
      parsed.data.status !== undefined &&
      parsed.data.status !== previousStatus &&
      (parsed.data.status === 'approved' || parsed.data.status === 'rejected')
    ) {
      await notifyUserAccountStatusChanged(
        { id: u.id, name: u.name, stageName: u.stageName, email: u.email, plan: u.plan },
        parsed.data.status,
      );
    }

    res.json({ user: sanitizeUser(u) });
  }),
);

// Admin: Permanently remove a non-admin user and their associated records/files from database & cloud storage
app.delete(
  '/api/admin/users/:id',
  requireAdmin,
  asyncRoute(async (req: AuthedRequest, res: Response) => {
    const db = req.freshDb ?? (await readFreshDb());
    const idx = db.users.findIndex((u) => u.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Member not found.' });
      return;
    }
    const target = db.users[idx];
    if (target.id === req.currentUser?.id) {
      res.status(400).json({ error: 'You cannot delete your own admin account.' });
      return;
    }
    if (target.role === 'admin') {
      res.status(400).json({ error: 'Admin accounts cannot be removed here.' });
      return;
    }

    const userReleases = db.releases.filter((r) => r.userId === target.id);
    const remainingReleases = db.releases.filter((r) => r.userId !== target.id);
    const userLabelsToRemove = db.labels.filter((l) => l.userId === target.id && !l.isGlobal);

    // Collect URLs still referenced by remaining releases so we never delete shared assets
    const sharedUrls = new Set<string>();
    for (const rel of remainingReleases) {
      if (rel.coverArtUrl) sharedUrls.add(rel.coverArtUrl.trim());
      for (const tr of rel.tracks) {
        if (tr.audioUrl) sharedUrls.add(tr.audioUrl.trim());
      }
    }

    const fileIdsToRemove = new Set<string>();
    const r2KeysToDelete = new Set<string>();
    const localFilesToDelete = new Set<string>();

    const candidateUrls = new Set<string>();
    for (const rel of userReleases) {
      if (rel.coverArtUrl) candidateUrls.add(rel.coverArtUrl.trim());
      for (const tr of rel.tracks) {
        if (tr.audioUrl) candidateUrls.add(tr.audioUrl.trim());
      }
    }

    const supabaseKeysToDelete = new Set<string>();

    for (const rawUrl of candidateUrls) {
      if (!rawUrl || sharedUrls.has(rawUrl)) continue;
      const apiMatch = rawUrl.match(/\/api\/files\/([^/?#]+)/);
      if (apiMatch && apiMatch[1]) {
        const meta = db.files.find((f) => f.id === apiMatch[1]);
        if (meta) {
          fileIdsToRemove.add(meta.id);
          if (meta.provider === 'r2') r2KeysToDelete.add(meta.diskName);
          else if (meta.provider === 'supabase') supabaseKeysToDelete.add(meta.diskName);
          else localFilesToDelete.add(meta.diskName);
        }
        continue;
      }
      const r2Key = extractR2KeyFromUrl(rawUrl);
      if (r2Key) {
        r2KeysToDelete.add(r2Key);
        const matchingMeta = db.files.find((f) => f.diskName === r2Key && f.provider === 'r2');
        if (matchingMeta) fileIdsToRemove.add(matchingMeta.id);
        continue;
      }
      const sbKey = extractSupabaseKeyFromUrl(rawUrl);
      if (sbKey) {
        supabaseKeysToDelete.add(sbKey);
        const matchingMeta = db.files.find((f) => f.diskName === sbKey && f.provider === 'supabase');
        if (matchingMeta) fileIdsToRemove.add(matchingMeta.id);
      }
    }

    // Also clean up any unreferenced files uploaded directly by this user
    const sharedFileIds = new Set<string>();
    for (const url of sharedUrls) {
      const apiMatch = url.match(/\/api\/files\/([^/?#]+)/);
      if (apiMatch && apiMatch[1]) sharedFileIds.add(apiMatch[1]);
      const r2Key = extractR2KeyFromUrl(url);
      if (r2Key) {
        const m = db.files.find((f) => f.diskName === r2Key && f.provider === 'r2');
        if (m) sharedFileIds.add(m.id);
      }
      const sbKey = extractSupabaseKeyFromUrl(url);
      if (sbKey) {
        const m = db.files.find((f) => f.diskName === sbKey && f.provider === 'supabase');
        if (m) sharedFileIds.add(m.id);
      }
    }
    for (const f of db.files) {
      if (f.uploadedBy === target.id && !sharedFileIds.has(f.id)) {
        fileIdsToRemove.add(f.id);
        if (f.provider === 'r2') r2KeysToDelete.add(f.diskName);
        else if (f.provider === 'supabase') {
          if (!f.publicUrl || extractSupabaseKeyFromUrl(f.publicUrl)) {
            supabaseKeysToDelete.add(f.diskName);
          }
        } else localFilesToDelete.add(f.diskName);
      }
    }

    let deletedFilesCount = 0;
    for (const key of r2KeysToDelete) {
      const removed = await deleteObjectFromR2(key);
      if (removed) deletedFilesCount += 1;
    }
    for (const key of supabaseKeysToDelete) {
      const removed = await deleteObjectFromSupabaseStorage(key);
      if (removed) deletedFilesCount += 1;
    }

    for (const diskName of localFilesToDelete) {
      try {
        const baseDir = path.resolve(UPLOADS_DIR);
        const safePath = path.resolve(baseDir, path.basename(diskName));
        if (safePath.startsWith(baseDir + path.sep) && fs.existsSync(safePath)) {
          fs.unlinkSync(safePath);
          deletedFilesCount += 1;
        }
      } catch (err) {
        console.error('Local file delete error:', err instanceof Error ? err.message : err);
      }
    }

    const labelIdsToRemove = new Set(userLabelsToRemove.map((l) => l.id));

    if (isSupabaseConfigured()) {
      await Promise.all([
        deleteRowFromSupabase('wavora_users', target.id),
        deleteRowsByColumnFromSupabase('wavora_releases', 'user_id', target.id),
        deleteRowsByColumnFromSupabase('wavora_artists', 'user_id', target.id),
        deleteRowsByColumnFromSupabase('wavora_statements', 'user_id', target.id),
        deleteRowsByColumnFromSupabase('wavora_payouts', 'user_id', target.id),
        deleteRowsByColumnFromSupabase('wavora_tickets', 'user_id', target.id),
        deleteRowsByColumnFromSupabase('wavora_oac_requests', 'user_id', target.id),
        deleteRowsByColumnFromSupabase('wavora_spotify_mappings', 'user_id', target.id),
        deleteRowsByColumnFromSupabase('wavora_broadcasts', 'target_user_id', target.id),
        ...Array.from(labelIdsToRemove).map((lid) => deleteRowFromSupabase('wavora_labels', lid)),
        ...Array.from(fileIdsToRemove).map((fid) => deleteRowFromSupabase('wavora_files', fid)),
      ]);
    }

    db.users = db.users.filter((u) => u.id !== target.id);
    db.releases = remainingReleases;
    db.artists = db.artists.filter((a) => a.userId !== target.id);
    db.statements = db.statements.filter((s) => s.userId !== target.id);
    db.payouts = db.payouts.filter((p) => p.userId !== target.id);
    db.tickets = db.tickets.filter((t) => t.userId !== target.id);
    db.oacRequests = db.oacRequests.filter((o) => o.userId !== target.id);
    db.spotifyMappings = (db.spotifyMappings || []).filter((m) => m.userId !== target.id);
    db.broadcasts = db.broadcasts.filter((b) => b.targetUserId !== target.id);
    db.labels = db.labels.filter((l) => !labelIdsToRemove.has(l.id));
    db.files = db.files.filter((f) => !fileIdsToRemove.has(f.id));
    saveLocalSnapshot(db);

    res.json({
      ok: true,
      deletedUserId: target.id,
      deletedReleasesCount: userReleases.length,
      deletedFilesCount,
    });
  }),
);

// Admin: OAC decision
app.patch(
  '/api/admin/oac/:id',
  requireAdmin,
  asyncRoute(async (req: AuthedRequest, res: Response) => {
    const parsed = z
      .object({
        status: z.enum(['Pending', 'Approved', 'Rejected']),
        adminNote: z.string().max(1000).default(''),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid OAC update.' });
      return;
    }
    const db = req.freshDb ?? (await readFreshDb());
    const idx = db.oacRequests.findIndex((o) => o.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'OAC request not found.' });
      return;
    }
    db.oacRequests[idx].status = parsed.data.status;
    db.oacRequests[idx].adminNote = parsed.data.adminNote;
    db.oacRequests[idx].updatedAt = new Date().toISOString();
    await commitDb(db, ['oacRequests']);
    res.json({ oacRequest: db.oacRequests[idx] });
  }),
);

// Admin: Spotify Profile Mapping decision
app.patch(
  '/api/admin/spotify-mappings/:id',
  requireAdmin,
  asyncRoute(async (req: AuthedRequest, res: Response) => {
    const parsed = z
      .object({
        status: z.enum(['Pending', 'Approved', 'Rejected']),
        adminNote: z.string().max(1000).default(''),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid Spotify mapping update.' });
      return;
    }
    const db = req.freshDb ?? (await readFreshDb());
    if (!Array.isArray(db.spotifyMappings)) db.spotifyMappings = [];
    const idx = db.spotifyMappings.findIndex((m) => m.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Spotify mapping request not found.' });
      return;
    }
    db.spotifyMappings[idx].status = parsed.data.status;
    db.spotifyMappings[idx].adminNote = parsed.data.adminNote.trim();
    db.spotifyMappings[idx].updatedAt = new Date().toISOString();
    await commitDb(db, ['spotifyMappings']);
    res.json({ spotifyMapping: db.spotifyMappings[idx] });
  }),
);

// Admin: Support Ticket reply
app.patch(
  '/api/admin/tickets/:id',
  requireAdmin,
  asyncRoute(async (req: AuthedRequest, res: Response) => {
    const parsed = z
      .object({
        status: z.enum(['Pending', 'Resolved']),
        adminReply: z.string().max(3000),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid ticket update.' });
      return;
    }
    const db = req.freshDb ?? (await readFreshDb());
    const idx = db.tickets.findIndex((t) => t.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Ticket not found.' });
      return;
    }
    db.tickets[idx].status = parsed.data.status;
    db.tickets[idx].adminReply = parsed.data.adminReply;
    db.tickets[idx].updatedAt = new Date().toISOString();
    await commitDb(db, ['tickets']);
    res.json({ ticket: db.tickets[idx] });
  }),
);

// Admin: Payout decision
app.patch(
  '/api/admin/payouts/:id',
  requireAdmin,
  asyncRoute(async (req: AuthedRequest, res: Response) => {
    const parsed = z
      .object({
        status: z.enum(['Pending', 'Approved', 'Rejected']),
        adminRemark: z.string().max(600).default(''),
        transactionId: z.string().max(120).default(''),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid payout update.' });
      return;
    }
    const db = req.freshDb ?? (await readFreshDb());
    const idx = db.payouts.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Payout request not found.' });
      return;
    }
    db.payouts[idx].status = parsed.data.status;
    db.payouts[idx].adminRemark = parsed.data.adminRemark;
    db.payouts[idx].transactionId = parsed.data.transactionId;
    db.payouts[idx].updatedAt = new Date().toISOString();
    await commitDb(db, ['payouts']);
    res.json({ payout: db.payouts[idx] });
  }),
);

// Admin: Post Royalty Statement
app.post(
  '/api/admin/statements',
  requireAdmin,
  asyncRoute(async (req: AuthedRequest, res: Response) => {
    const parsed = z
      .object({
        userId: z.string().min(1),
        releaseId: z.string().default(''),
        releaseName: z.string().trim().min(1).max(200),
        month: z.string().trim().min(4).max(20),
        currency: z.enum(['INR', 'USD']),
        amount: z.number().nonnegative().max(100000000),
        note: z.string().trim().max(400).default(''),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Check royalty entry fields.' });
      return;
    }
    const db = req.freshDb ?? (await readFreshDb());
    const record: RoyaltyStatement = {
      id: makeId('stmt'),
      userId: parsed.data.userId,
      releaseId: parsed.data.releaseId,
      releaseName: parsed.data.releaseName,
      month: parsed.data.month,
      currency: parsed.data.currency,
      amount: Number(parsed.data.amount.toFixed(2)),
      note: parsed.data.note,
      createdAt: new Date().toISOString(),
    };
    db.statements.unshift(record);
    await commitDb(db, ['statements']);
    res.status(201).json({ statement: record });
  }),
);

// Admin: Broadcasts
app.post(
  '/api/admin/broadcasts',
  requireAdmin,
  asyncRoute(async (req: AuthedRequest, res: Response) => {
    const parsed = z
      .object({
        title: z.string().trim().min(2, 'Enter a headline.').max(140),
        message: z.string().trim().min(4, 'Enter the announcement text.').max(1500),
        severity: z.enum(['Info', 'Success', 'Warning', 'Critical']),
        targetUserId: z.string().nullable(),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Check broadcast fields.' });
      return;
    }
    const db = req.freshDb ?? (await readFreshDb());
    let targetName = 'Everyone';
    if (parsed.data.targetUserId) {
      const found = db.users.find((u) => u.id === parsed.data.targetUserId);
      if (!found) {
        res.status(404).json({ error: 'Selected artist was not found.' });
        return;
      }
      targetName = found.stageName;
    }
    const record: BroadcastMessage = {
      id: makeId('brd'),
      title: parsed.data.title,
      message: parsed.data.message,
      severity: parsed.data.severity,
      targetUserId: parsed.data.targetUserId,
      targetName,
      createdBy: req.currentUser!.name,
      createdAt: new Date().toISOString(),
    };
    db.broadcasts.unshift(record);
    await commitDb(db, ['broadcasts']);
    res.status(201).json({ broadcast: record });
  }),
);

app.delete(
  '/api/admin/broadcasts/:id',
  requireAdmin,
  asyncRoute(async (req: AuthedRequest, res: Response) => {
    const db = req.freshDb ?? (await readFreshDb());
    if (isSupabaseConfigured()) {
      await deleteRowFromSupabase('wavora_broadcasts', req.params.id);
    }
    db.broadcasts = db.broadcasts.filter((b) => b.id !== req.params.id);
    saveLocalSnapshot(db);
    res.json({ ok: true });
  }),
);

// Pear AI Assistant (music & Wavora Live distribution specialist, RBAC + impersonation scoped)
const pearChatSchema = z.object({
  message: z.string().trim().min(1, 'Type a message for Pear.').max(2000),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(4000),
      }),
    )
    .max(20)
    .optional()
    .default([]),
  asUserId: z.string().max(120).optional(),
});

app.post(
  '/api/pear/chat',
  requireAuthFast,
  asyncRoute(async (req: AuthedRequest, res: Response) => {
    const parsed = pearChatSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Check your message.' });
      return;
    }

    const db = req.freshDb ?? readDb();
    const me = req.currentUser!;
    const requestedAsUserId = (parsed.data.asUserId || '').trim();
    const isImpersonating =
      me.role === 'admin' && Boolean(requestedAsUserId) && requestedAsUserId !== me.id;
    const targetUser = isImpersonating
      ? db.users.find((u) => u.id === requestedAsUserId) ?? me
      : me;
    const isAdminFullView = me.role === 'admin' && !isImpersonating;

    const contextJson = buildPearContext(db, me, targetUser, isAdminFullView);

    try {
      const result = await askPear({
        message: parsed.data.message,
        history: parsed.data.history,
        contextJson,
        isAdminFullView,
      });
      res.json({
        model: 'Pear',
        reply: result.reply,
        scope: isAdminFullView ? 'admin' : 'artist',
      });
    } catch (err: unknown) {
      const statusCode = (err as { statusCode?: number })?.statusCode || 502;
      const message =
        err instanceof Error ? err.message : 'Pear could not respond right now. Please retry.';
      res.status(statusCode).json({ error: message });
    }
  }),
);

// Real-time SSE streaming chat endpoint for instant Pear replies
app.post(
  '/api/pear/chat/stream',
  requireAuthFast,
  asyncRoute(async (req: AuthedRequest, res: Response) => {
    const parsed = pearChatSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Check your message.' });
      return;
    }

    const db = req.freshDb ?? readDb();
    const me = req.currentUser!;
    const requestedAsUserId = (parsed.data.asUserId || '').trim();
    const isImpersonating =
      me.role === 'admin' && Boolean(requestedAsUserId) && requestedAsUserId !== me.id;
    const targetUser = isImpersonating
      ? db.users.find((u) => u.id === requestedAsUserId) ?? me
      : me;
    const isAdminFullView = me.role === 'admin' && !isImpersonating;

    const contextJson = buildPearContext(db, me, targetUser, isAdminFullView);

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const abortController = new AbortController();
    const onClose = () => {
      if (!res.writableEnded) {
        abortController.abort();
      }
    };
    req.on('close', onClose);

    const writeEvent = (payload: Record<string, unknown>) => {
      if (res.writableEnded) return;
      res.write(`data: ${JSON.stringify(payload)}\n\n`);
    };

    try {
      await streamPear({
        message: parsed.data.message,
        history: parsed.data.history,
        contextJson,
        isAdminFullView,
        abortSignal: abortController.signal,
        onDelta: (chunk) => {
          writeEvent({ type: 'delta', text: chunk });
        },
      });
      writeEvent({ type: 'done' });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Pear could not respond right now. Please retry.';
      writeEvent({ type: 'error', error: message });
    } finally {
      req.off('close', onClose);
      if (!res.writableEnded) {
        res.end();
      }
    }
  }),
);

function normalizePearMetaKey(
  releaseName: string,
  mainArtist: string,
  featuredArtists: string,
): string {
  const norm = (v: string) => v.trim().toLowerCase().replace(/\s+/g, ' ');
  return `${norm(releaseName)}|${norm(mainArtist)}|${norm(featuredArtists)}`;
}

// HMAC helpers so cover review verdicts (including Admin-only AI signals & matched metadata) cannot be tampered with client-side
function signPearReviewToken(
  review: NonNullable<ReleaseRecord['pearCoverReview']>,
  metaKey: string,
): string {
  const secret = getSessionSecret();
  const payload = Buffer.from(JSON.stringify({ review, metaKey }), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(`pear_rev:${payload}`).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyPearReviewToken(
  token: string,
): { review: NonNullable<ReleaseRecord['pearCoverReview']>; metaKey: string } | undefined {
  try {
    const [payload, sig] = token.split('.');
    if (!payload || !sig) return undefined;
    const expected = crypto
      .createHmac('sha256', getSessionSecret())
      .update(`pear_rev:${payload}`)
      .digest('base64url');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return undefined;
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      review?: NonNullable<ReleaseRecord['pearCoverReview']>;
      metaKey?: string;
    };
    const review = parsed?.review;
    if (!review || typeof review.approved !== 'boolean' || !review.checks) return undefined;
    return {
      review,
      metaKey: typeof parsed.metaKey === 'string' ? parsed.metaKey : '',
    };
  } catch {
    return undefined;
  }
}

function signPearManualPermit(userId: string, metaKey: string): string {
  const secret = getSessionSecret();
  const payload = Buffer.from(
    JSON.stringify({ uid: userId, metaKey, exp: Date.now() + 10 * 60 * 1000 }),
    'utf8',
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', secret)
    .update(`pear_man_permit:${payload}`)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyPearManualPermit(token: string, userId: string, metaKey: string): boolean {
  try {
    const [payload, sig] = token.split('.');
    if (!payload || !sig) return false;
    const expected = crypto
      .createHmac('sha256', getSessionSecret())
      .update(`pear_man_permit:${payload}`)
      .digest('base64url');
    const a = Buffer.from(sig, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as {
      uid?: string;
      metaKey?: string;
      exp?: number;
    };
    if (!parsed || parsed.uid !== userId || parsed.metaKey !== metaKey) return false;
    if (typeof parsed.exp !== 'number' || parsed.exp < Date.now()) return false;
    return true;
  } catch {
    return false;
  }
}

const pearCoverReviewSchema = z.object({
  imageBase64: z.string().min(100, 'Cover image data is missing.').max(6_500_000),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']).optional().default('image/jpeg'),
  releaseName: z.string().trim().min(1, 'Enter Release Name in Step 1 before uploading cover art.').max(200),
  mainArtist: z.string().trim().min(1, 'Select Main Artist in Step 1 before uploading cover art.').max(200),
  featuredArtists: z.string().max(300).optional().default(''),
});

// Artist & Admin: Instant Pear cover art review on upload
app.post(
  '/api/pear/review-cover',
  requireAuthFast,
  asyncRoute(async (req: AuthedRequest, res: Response) => {
    const parsed = pearCoverReviewSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid cover image payload.' });
      return;
    }

    const metaKey = normalizePearMetaKey(
      parsed.data.releaseName,
      parsed.data.mainArtist,
      parsed.data.featuredArtists,
    );

    try {
      const fullReview = await reviewCoverArtWithPear({
        imageBase64: parsed.data.imageBase64,
        mimeType: parsed.data.mimeType,
        releaseName: parsed.data.releaseName,
        mainArtist: parsed.data.mainArtist,
        featuredArtists: parsed.data.featuredArtists,
        source: 'upload',
      });
      const reviewToken = signPearReviewToken(fullReview, metaKey);
      const manualFallbackPermit = !fullReview.approved
        ? signPearManualPermit(req.currentUser!.id, metaKey)
        : undefined;
      const responseReview =
        req.currentUser!.role === 'admin' ? fullReview : stripAdminPearFields(fullReview);
      res.json({
        review: responseReview,
        reviewToken,
        metaKey,
        ...(manualFallbackPermit ? { manualFallbackPermit } : {}),
      });
    } catch (err: unknown) {
      const statusCode = (err as { statusCode?: number })?.statusCode || 503;
      const message =
        err instanceof Error ? err.message : 'Pear could not review the cover art right now.';
      const canUseManualFallback = statusCode >= 429 || statusCode === 403;
      const manualFallbackPermit = canUseManualFallback
        ? signPearManualPermit(req.currentUser!.id, metaKey)
        : undefined;
      res.status(statusCode).json({
        error: message,
        ...(manualFallbackPermit ? { manualFallbackPermit } : {}),
      });
    }
  }),
);

// Artist fallback: strictly gated by a server-issued manualFallbackPermit from a failed multi-stage Pear scan
const pearManualReviewSchema = z.object({
  releaseName: z.string().trim().min(1, 'Enter Release Name in Step 1 first.').max(200),
  mainArtist: z.string().trim().min(1, 'Select Main Artist in Step 1 first.').max(200),
  featuredArtists: z.string().max(300).optional().default(''),
  manualFallbackPermit: z.string().min(20, 'Pear must attempt cover art verification first.').max(2000),
  rejectedSummary: z.string().trim().max(300).optional(),
  rejectedReasons: z.array(z.string().trim().max(300)).max(6).optional(),
});

app.post(
  '/api/pear/manual-review-token',
  requireAuthFast,
  asyncRoute(async (req: AuthedRequest, res: Response) => {
    const parsed = pearManualReviewSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Check release details.' });
      return;
    }

    const metaKey = normalizePearMetaKey(
      parsed.data.releaseName,
      parsed.data.mainArtist,
      parsed.data.featuredArtists,
    );
    if (!verifyPearManualPermit(parsed.data.manualFallbackPermit, req.currentUser!.id, metaKey)) {
      res.status(403).json({
        error: 'Manual review is only available after Pear checks or attempts to check this cover art.',
      });
      return;
    }

    const cleanReasons = (parsed.data.rejectedReasons || []).filter(Boolean).slice(0, 4);
    const hasRejectionContext = Boolean(parsed.data.rejectedSummary || cleanReasons.length > 0);

    const fullReview: NonNullable<ReleaseRecord['pearCoverReview']> = {
      approved: true,
      summary: hasRejectionContext
        ? 'Submitted for manual admin cover art review after Pear AI flagged issues.'
        : 'Submitted for manual admin cover art review (Pear scan could not complete after failover retries).',
      reasons: cleanReasons,
      checks: {
        hasSongName: false,
        hasArtistName: false,
        featuredPrefixOk: false,
        noCompanyLogo: false,
        noNumbers: false,
        hasParentalAdvisory: false,
      },
      aiGeneratedLikelihood: 'uncertain',
      aiConfidence: 0,
      aiSignals: hasRejectionContext
        ? [
            'Manual cover review requested after Pear AI rejection',
            ...(parsed.data.rejectedSummary ? [`Pear note: ${parsed.data.rejectedSummary}`] : []),
            ...cleanReasons.map((r) => `Flagged: ${r}`),
          ]
        : ['Manual cover review requested after Pear failover retries'],
      checkedAt: new Date().toISOString(),
      source: 'manual-fallback',
    };
    const reviewToken = signPearReviewToken(fullReview, metaKey);
    const responseReview =
      req.currentUser!.role === 'admin' ? fullReview : stripAdminPearFields(fullReview);
    res.json({
      review: responseReview,
      reviewToken,
      metaKey,
    });
  }),
);

// Admin: Scan any existing release cover art with Pear (persists AI-generated check + compliance review)
app.post(
  '/api/admin/releases/:id/pear-review',
  requireAdmin,
  asyncRoute(async (req: AuthedRequest, res: Response) => {
    const parsed = z
      .object({
        imageBase64: z.string().min(100, 'Cover image data is missing.').max(6_500_000),
        mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']).optional().default('image/jpeg'),
      })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid image payload.' });
      return;
    }

    const db = req.freshDb ?? (await readFreshDb());
    const rel = db.releases.find((r) => r.id === req.params.id);
    if (!rel) {
      res.status(404).json({ error: 'Release not found.' });
      return;
    }

    try {
      const review = await reviewCoverArtWithPear({
        imageBase64: parsed.data.imageBase64,
        mimeType: parsed.data.mimeType,
        releaseName: rel.releaseName,
        mainArtist: rel.mainArtist,
        featuredArtists: rel.featuredArtists,
        source: 'admin-scan',
      });
      rel.pearCoverReview = review;
      await commitDb(db, ['releases']);
      res.json({ release: rel, review });
    } catch (err: unknown) {
      const statusCode = (err as { statusCode?: number })?.statusCode || 502;
      const message =
        err instanceof Error ? err.message : 'Pear could not scan the cover art right now.';
      res.status(statusCode).json({ error: message });
    }
  }),
);

// Async API error handler (prevents dropped requests or opaque hangs if DB sync fails)
app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const formatted = formatUpstreamApiError(err, 'Database connectivity error. Please retry.', 503);
  console.error('API error:', err instanceof Error ? err.message : err);
  if (res.headersSent) return;
  res.status(formatted.status).json({ error: formatted.message });
});

async function ensureAdminAccount() {
  const adminEmail = (process.env.ADMIN_EMAIL || 'admin@g.g').trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || '232323';
  const db = readDb();
  const existing = db.users.find((u) => u.email.toLowerCase() === adminEmail);
  let changed = false;

  if (existing) {
    if (existing.role !== 'admin') {
      existing.role = 'admin';
      changed = true;
    }
    if (existing.status !== 'approved') {
      existing.status = 'approved';
      changed = true;
    }
    if (!verifyPassword(adminPassword, existing.passwordHash)) {
      existing.passwordHash = hashPassword(adminPassword);
      changed = true;
    }
  } else {
    const now = new Date();
    const end = new Date(now.getTime() + 365 * 86400_000 * 5);
    db.users.unshift({
      id: 'usr_admin_yume',
      email: adminEmail,
      name: 'WAVORA Admin',
      stageName: 'WAVORA Admin',
      role: 'admin',
      plan: 'Free',
      status: 'approved',
      planStartDate: now.toISOString().slice(0, 10),
      planEndDate: end.toISOString().slice(0, 10),
      authorizedCLines: ['© 2026 WAVORA LIVE', '© 2026 Damn Studios'],
      authorizedPLines: ['℗ 2026 WAVORA LIVE', '℗ 2026 Damn Studios'],
      payoutDetails: {
        preferredMethod: 'UPI',
        upiId: '',
        bankName: '',
        accountNumber: '',
        ifscCode: '',
        accountHolderName: 'WAVORA Admin',
      },
      passwordHash: hashPassword(adminPassword),
      createdAt: now.toISOString(),
    });
    changed = true;
  }

  // Always guarantee global Damn Studios label exists
  if (!db.labels.some((l) => l.name.toLowerCase() === 'damn studios')) {
    db.labels.unshift({
      id: 'lbl_global_damn_studios',
      userId: null,
      name: 'Damn Studios',
      ownerName: 'WAVORA LIVE Global',
      isGlobal: true,
      createdAt: new Date().toISOString(),
    });
    changed = true;
  }

  if (changed) {
    await commitDb(db, ['users', 'labels']).catch((err) => {
      console.error('Admin bootstrap commit failed:', err instanceof Error ? err.message : err);
    });
  }
}

async function ensureMigratedCoverArtAssets(db: DatabaseState): Promise<boolean> {
  let updatedAny = false;
  for (const spec of MIGRATED_COVER_ASSETS) {
    const absPath = path.resolve(process.cwd(), spec.localAssetPath);
    if (!fs.existsSync(absPath)) continue;

    const existingFile = db.files.find((f) => f.id === spec.fileId);
    const existingRelease = db.releases.find((r) => r.id === spec.releaseId);
    const fileUrlBroken =
      !existingFile?.publicUrl ||
      existingFile.publicUrl.includes('piqzvuooqdrobqqewgtx.supabase.co') ||
      existingFile.publicUrl.startsWith('/assets/');
    const releaseCoverBroken =
      !existingRelease?.coverArtUrl ||
      existingRelease.coverArtUrl.includes('piqzvuooqdrobqqewgtx.supabase.co') ||
      existingRelease.coverArtUrl.startsWith('/assets/');

    if (!fileUrlBroken && !releaseCoverBroken && existingFile?.size && existingFile.size > 0) {
      continue;
    }

    const buf = fs.readFileSync(absPath);
    let r2PublicUrl = '';
    let sbPublicUrl = '';

    if (isR2Configured()) {
      try {
        r2PublicUrl = await uploadBufferToR2(spec.storageKey, buf, spec.mimeType);
      } catch (err) {
        console.warn(`R2 upload skipped for ${spec.fileId}:`, err instanceof Error ? err.message : err);
      }
    }
    if (isSupabaseStorageConfigured()) {
      try {
        sbPublicUrl = await uploadBufferToSupabaseStorage(spec.storageKey, buf, spec.mimeType, true);
      } catch (err) {
        console.warn(`Supabase Storage upload skipped for ${spec.fileId}:`, err instanceof Error ? err.message : err);
      }
    }

    const provider: 'r2' | 'supabase' | 'local' = r2PublicUrl
      ? 'r2'
      : sbPublicUrl
        ? 'supabase'
        : isR2Configured()
          ? 'r2'
          : 'local';
    const resolvedPublicUrl = r2PublicUrl || sbPublicUrl || spec.fallbackPublicUrl;

    if (existingFile) {
      existingFile.provider = provider;
      existingFile.diskName = spec.storageKey;
      existingFile.size = buf.length;
      existingFile.mimeType = spec.mimeType;
      existingFile.safeFilename = spec.safeFilename;
      existingFile.publicUrl = resolvedPublicUrl;
      existingFile.kind = 'cover';
    } else {
      db.files.push({
        id: spec.fileId,
        originalName: path.basename(absPath),
        safeFilename: spec.safeFilename,
        mimeType: spec.mimeType,
        diskName: spec.storageKey,
        size: buf.length,
        uploadedBy: spec.ownerId,
        createdAt: new Date().toISOString(),
        provider,
        kind: 'cover',
        publicUrl: resolvedPublicUrl,
      });
    }

    if (existingRelease) {
      existingRelease.coverArtUrl = resolvedPublicUrl;
    }
    updatedAny = true;
  }
  return updatedAny;
}

async function ensureWavoraMigrationSeed() {
  const db = readDb();
  const { changedTables, addedCounts } = mergeWavoraMigrationSeed(db);
  const coverSynced = await ensureMigratedCoverArtAssets(db);
  const finalTables = new Set(changedTables);
  if (coverSynced) {
    finalTables.add('files');
    finalTables.add('releases');
  }
  if (finalTables.size > 0) {
    await commitDb(db, Array.from(finalTables)).catch((err) => {
      console.error('Migration seed commit failed:', err instanceof Error ? err.message : err);
    });
    console.log(
      `Wavora migration seed applied: +${addedCounts.users} users, +${addedCounts.labels} labels, +${addedCounts.artists} artists, +${addedCounts.files} files, +${addedCounts.releases} releases${coverSynced ? ', +3 synced cover artworks' : ''}.`,
    );
  }
}

let readyPromise: Promise<void> | null = null;

export function ensureServerReady(): Promise<void> {
  if (!readyPromise) {
    readyPromise = (async () => {
      if (isSupabaseConfigured()) {
        try {
          const remote = await loadDatabaseFromSupabase();
          if (remote && remote.users.length > 0) {
            setCachedDb(remote);
            console.log(`Supabase connected — loaded ${remote.users.length} users.`);
          } else if (remote) {
            const seed = readDb();
            await pushDatabaseToSupabase(seed);
            console.log('Supabase connected — seeded initial WAVORA LIVE records.');
          }
        } catch (err) {
          console.error(
            'Supabase startup sync skipped (check SUPABASE_URL, secret key, and schema.sql):',
            err instanceof Error ? err.message : err,
          );
        }
      }
      await ensureAdminAccount();
      await ensureWavoraMigrationSeed();
    })();
  }
  return readyPromise;
}

async function startServer() {
  await ensureServerReady();
  const httpServer = http.createServer(app);
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR === 'true';
    if (disableHmr) {
      app.get('/@vite/client', (_req, res) => {
        res.type('application/javascript').send(`
const sheets = new Map();
export function updateStyle(id, content) {
  let style = sheets.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheets.set(id, style);
  } else {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheets.get(id);
  if (style) {
    style.remove();
    sheets.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) { return url; }
export class ErrorOverlay {}
`);
      });
    }
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server: httpServer },
        ws: disableHmr ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`WAVORA LIVE server listening on http://localhost:${PORT}`);
  });
}

if (!process.env.VERCEL) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}

export default app;
