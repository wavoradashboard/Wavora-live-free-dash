import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
  UploadPartCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { DatabaseState, StoredFileMeta, StoredUser } from './store.ts';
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
} from '../src/types.ts';

function getSupabaseEnv() {
  const url = (process.env.SUPABASE_URL || '').trim();
  const key = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    ''
  ).trim();
  return { url, key };
}

let supabaseClient: SupabaseClient | null = null;
let supabaseInitKey = '';

export function isSupabaseConfigured(): boolean {
  const { url, key } = getSupabaseEnv();
  return Boolean(url && key);
}

export function getSupabase(): SupabaseClient | null {
  const { url, key } = getSupabaseEnv();
  if (!url || !key) return null;
  const sig = `${url}:${key.length}`;
  if (!supabaseClient || supabaseInitKey !== sig) {
    supabaseClient = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (input, init) => {
          const signal =
            init?.signal ??
            (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
              ? AbortSignal.timeout(10000)
              : undefined);
          return fetch(input, { ...init, cache: 'no-store', ...(signal ? { signal } : {}) });
        },
      },
    });
    supabaseInitKey = sig;
  }
  return supabaseClient;
}

export async function pingSupabase(): Promise<{
  configured: boolean;
  connected: boolean;
  latencyMs?: number;
  error?: string;
}> {
  if (!isSupabaseConfigured()) {
    return { configured: false, connected: false };
  }
  const sb = getSupabase();
  if (!sb) {
    return { configured: false, connected: false };
  }
  const started = Date.now();
  try {
    const { error } = await sb
      .from('wavora_users')
      .select('id', { count: 'exact', head: true });
    const latencyMs = Date.now() - started;
    if (error) {
      return { configured: true, connected: false, latencyMs, error: error.message };
    }
    return { configured: true, connected: true, latencyMs };
  } catch (err) {
    return {
      configured: true,
      connected: false,
      latencyMs: Date.now() - started,
      error: err instanceof Error ? err.message : 'Supabase ping failed',
    };
  }
}

const SPOTIFY_MAPPING_CARRIER_CATEGORY = '__SPOTIFY_MAPPING__';
export const COVER_THUMB_CARRIER_CATEGORY = '__COVER_THUMB__';
const USER_PLAN_CARRIER_CATEGORY = '__USER_PLAN__';
const FILE_META_CARRIER_CATEGORY = '__FILE_META__';
const RELEASE_STATUS_CARRIER_CATEGORY = '__RELEASE_STATUS__';
export const PEAR_COVER_REVIEW_CARRIER_CATEGORY = '__PEAR_COVER_CHECK__';
export const RELEASE_RESUBMITTED_CARRIER_CATEGORY = '__RELEASE_RESUBMITTED__';

export function getReleaseResubmittedCarrierId(releaseId: string): string {
  return `rresub_${releaseId}`;
}

interface ReleaseResubmittedCarrierPayload {
  releaseId: string;
  resubmitted: boolean;
  resubmittedAt?: string;
}

function toSupabaseReleaseResubmittedCarrierTicketRow(r: ReleaseRecord) {
  const payload: ReleaseResubmittedCarrierPayload = {
    releaseId: r.id,
    resubmitted: true,
    resubmittedAt: r.resubmittedAt || r.updatedAt || new Date().toISOString(),
  };
  return {
    id: getReleaseResubmittedCarrierId(r.id),
    user_id: r.userId,
    artist_name: r.mainArtist || 'Artist',
    artist_email: r.artistEmail || '',
    subject: `Release Re-Submitted: ${r.releaseName}`,
    category: RELEASE_RESUBMITTED_CARRIER_CATEGORY,
    message: JSON.stringify(payload),
    status: 'Resolved',
    admin_reply: '',
    created_at: r.submittedAt || new Date().toISOString(),
    updated_at: payload.resubmittedAt,
  };
}

export function getPearCoverReviewCarrierId(releaseId: string): string {
  return `pear_${releaseId}`;
}

interface PearCoverReviewCarrierPayload {
  releaseId: string;
  review: NonNullable<ReleaseRecord['pearCoverReview']>;
}

function toSupabasePearCoverReviewCarrierTicketRow(r: ReleaseRecord) {
  const payload: PearCoverReviewCarrierPayload = {
    releaseId: r.id,
    review: r.pearCoverReview!,
  };
  return {
    id: getPearCoverReviewCarrierId(r.id),
    user_id: r.userId,
    artist_name: r.mainArtist || 'Artist',
    artist_email: r.artistEmail || '',
    subject: `Pear Cover Check: ${r.releaseName}`,
    category: PEAR_COVER_REVIEW_CARRIER_CATEGORY,
    message: JSON.stringify(payload),
    status: 'Resolved',
    admin_reply: '',
    created_at: r.submittedAt || new Date().toISOString(),
    updated_at: r.pearCoverReview?.checkedAt || r.updatedAt || new Date().toISOString(),
  };
}

function getReleaseStatusCarrierId(releaseId: string): string {
  return `rstat_${releaseId}`;
}

interface ReleaseStatusCarrierPayload {
  releaseId: string;
  status: ReleaseRecord['status'];
}

function toSupabaseReleaseStatusCarrierTicketRow(r: ReleaseRecord) {
  const payload: ReleaseStatusCarrierPayload = {
    releaseId: r.id,
    status: r.status,
  };
  return {
    id: getReleaseStatusCarrierId(r.id),
    user_id: r.userId,
    artist_name: r.mainArtist || 'Artist',
    artist_email: r.artistEmail || '',
    subject: `Release Status: ${r.status}`,
    category: RELEASE_STATUS_CARRIER_CATEGORY,
    message: JSON.stringify(payload),
    status: 'Resolved',
    admin_reply: '',
    created_at: r.submittedAt || new Date().toISOString(),
    updated_at: r.updatedAt || new Date().toISOString(),
  };
}

function isReleaseStatusCheckConstraintError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '').toLowerCase();
  return (
    code === '23514' ||
    msg.includes('wavora_releases_status_check') ||
    (msg.includes('check constraint') && msg.includes('status'))
  );
}

export function getCoverThumbCarrierId(releaseId: string): string {
  return `cthumb_${releaseId}`;
}

export function getFileMetaCarrierId(fileId: string): string {
  return `fmeta_${fileId}`;
}

interface FileMetaCarrierPayload {
  fileId: string;
  safeFilename?: string;
  kind?: 'cover' | 'audio';
  publicUrl?: string;
}

function toSupabaseFileMetaCarrierTicketRow(f: StoredFileMeta) {
  const payload: FileMetaCarrierPayload = {
    fileId: f.id,
    safeFilename: f.safeFilename || '',
    kind: f.kind,
    publicUrl: f.publicUrl || '',
  };
  return {
    id: getFileMetaCarrierId(f.id),
    user_id: f.uploadedBy,
    artist_name: f.kind || 'file',
    artist_email: '',
    subject: `File Meta: ${f.safeFilename || f.originalName}`,
    category: FILE_META_CARRIER_CATEGORY,
    message: JSON.stringify(payload),
    status: 'Resolved',
    admin_reply: '',
    created_at: f.createdAt || new Date().toISOString(),
    updated_at: f.createdAt || new Date().toISOString(),
  };
}

function isMissingFileMetaColumnError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '').toLowerCase();
  return (
    code === 'PGRST204' ||
    code === '42703' ||
    ((msg.includes('public_url') || msg.includes('safe_filename') || msg.includes('kind')) &&
      (msg.includes('column') || msg.includes('schema cache') || msg.includes('could not find')))
  );
}

export function getUserPlanCarrierId(userId: string): string {
  return `uplan_${userId}`;
}

interface UserPlanCarrierPayload {
  userId: string;
  plan: 'Free' | 'Pro';
}

function toSupabaseUserPlanCarrierTicketRow(u: StoredUser) {
  const payload: UserPlanCarrierPayload = {
    userId: u.id,
    plan: u.plan === 'Pro' ? 'Pro' : 'Free',
  };
  return {
    id: getUserPlanCarrierId(u.id),
    user_id: u.id,
    artist_name: u.stageName || u.name || 'Artist',
    artist_email: u.email || '',
    subject: `Plan Tier: ${payload.plan}`,
    category: USER_PLAN_CARRIER_CATEGORY,
    message: JSON.stringify(payload),
    status: 'Resolved',
    admin_reply: '',
    created_at: u.createdAt || new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
}

function isPlanCheckConstraintError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '').toLowerCase();
  return (
    code === '23514' ||
    msg.includes('wavora_users_plan_check') ||
    (msg.includes('check constraint') && msg.includes('plan'))
  );
}

interface CoverThumbCarrierPayload {
  releaseId: string;
  thumbnailUrl: string;
  driveFileId: string;
  thumbnailFallbackUrl: string;
}

function toSupabaseCoverThumbCarrierTicketRow(r: ReleaseRecord) {
  const payload: CoverThumbCarrierPayload = {
    releaseId: r.id,
    thumbnailUrl: r.thumbnailUrl || '',
    driveFileId: r.driveFileId || '',
    thumbnailFallbackUrl: r.thumbnailFallbackUrl || '',
  };
  return {
    id: getCoverThumbCarrierId(r.id),
    user_id: r.userId,
    artist_name: r.mainArtist || 'Artist',
    artist_email: r.artistEmail || '',
    subject: `Cover Thumb: ${r.releaseName || r.id}`,
    category: COVER_THUMB_CARRIER_CATEGORY,
    message: JSON.stringify(payload),
    status: 'Resolved',
    admin_reply: '',
    created_at: r.submittedAt || new Date().toISOString(),
    updated_at: r.updatedAt || new Date().toISOString(),
  };
}

function isMissingReleaseThumbColumnError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '').toLowerCase();
  return (
    code === 'PGRST204' ||
    code === '42703' ||
    ((msg.includes('thumbnail_url') || msg.includes('drive_file_id')) &&
      (msg.includes('column') || msg.includes('schema cache') || msg.includes('could not find')))
  );
}

function isMissingRelationError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = String(err.code || '');
  const msg = String(err.message || '').toLowerCase();
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    msg.includes('wavora_spotify_mappings') &&
      (msg.includes('does not exist') || msg.includes('schema cache') || msg.includes('could not find'))
  );
}

export async function loadDatabaseFromSupabase(): Promise<DatabaseState | null> {
  const sb = getSupabase();
  if (!sb) return null;

  const [
    usersRes,
    labelsRes,
    artistsRes,
    releasesRes,
    statementsRes,
    payoutsRes,
    ticketsRes,
    oacRes,
    spotifyMappingsRes,
    broadcastsRes,
    filesRes,
  ] = await Promise.all([
    sb.from('wavora_users').select('*').order('created_at', { ascending: false }),
    sb.from('wavora_labels').select('*').order('created_at', { ascending: false }),
    sb.from('wavora_artists').select('*').order('created_at', { ascending: false }),
    sb.from('wavora_releases').select('*').order('submitted_at', { ascending: false }),
    sb.from('wavora_statements').select('*').order('created_at', { ascending: false }),
    sb.from('wavora_payouts').select('*').order('created_at', { ascending: false }),
    sb.from('wavora_tickets').select('*').order('created_at', { ascending: false }),
    sb.from('wavora_oac_requests').select('*').order('created_at', { ascending: false }),
    sb.from('wavora_spotify_mappings').select('*').order('created_at', { ascending: false }),
    sb.from('wavora_broadcasts').select('*').order('created_at', { ascending: false }),
    sb.from('wavora_files').select('*').order('created_at', { ascending: false }),
  ]);

  const spotifyMissing = isMissingRelationError(spotifyMappingsRes.error);

  const firstError =
    usersRes.error ||
    labelsRes.error ||
    artistsRes.error ||
    releasesRes.error ||
    statementsRes.error ||
    payoutsRes.error ||
    ticketsRes.error ||
    oacRes.error ||
    (!spotifyMissing ? spotifyMappingsRes.error : null) ||
    broadcastsRes.error ||
    filesRes.error;

  if (firstError) {
    throw new Error(`Supabase read error: ${firstError.message}`);
  }

  const users: StoredUser[] = (usersRes.data || []).map((r: Record<string, unknown>) => ({
    id: String(r.id),
    email: String(r.email),
    name: String(r.name),
    stageName: String(r.stage_name),
    role: r.role === 'admin' ? 'admin' : 'artist',
    plan: r.plan === 'Pro' ? 'Pro' : 'Free',
    status: (r.status as StoredUser['status']) || 'pending',
    planStartDate: String(r.plan_start_date),
    planEndDate: String(r.plan_end_date),
    authorizedCLines: Array.isArray(r.authorized_c_lines) ? (r.authorized_c_lines as string[]) : [],
    authorizedPLines: Array.isArray(r.authorized_p_lines) ? (r.authorized_p_lines as string[]) : [],
    payoutDetails: (r.payout_details as StoredUser['payoutDetails']) || {
      preferredMethod: 'UPI',
      upiId: '',
      bankName: '',
      accountNumber: '',
      ifscCode: '',
      accountHolderName: String(r.name),
    },
    emailVerified: true,
    passwordHash: String(r.password_hash),
    createdAt: String(r.created_at),
  }));

  const labels: LabelRecord[] = (labelsRes.data || []).map((r: Record<string, unknown>) => ({
    id: String(r.id),
    userId: r.user_id ? String(r.user_id) : null,
    name: String(r.name),
    ownerName: String(r.owner_name),
    isGlobal: Boolean(r.is_global),
    createdAt: String(r.created_at),
  }));

  const artists: ArtistProfile[] = (artistsRes.data || []).map((r: Record<string, unknown>) => ({
    id: String(r.id),
    userId: String(r.user_id),
    name: String(r.name),
    spotifyUrl: String(r.spotify_url || ''),
    appleMusicUrl: String(r.apple_music_url || ''),
    instagramUrl: String(r.instagram_url || ''),
    defaultCLine: String(r.default_c_line || ''),
    defaultPLine: String(r.default_p_line || ''),
    createdAt: String(r.created_at),
  }));

  const releases: ReleaseRecord[] = (releasesRes.data || []).map((r: Record<string, unknown>) => ({
    id: String(r.id),
    userId: String(r.user_id),
    artistEmail: String(r.artist_email),
    releaseName: String(r.release_name),
    releaseType: (r.release_type as ReleaseRecord['releaseType']) || 'Single',
    mainArtist: String(r.main_artist),
    featuredArtists: String(r.featured_artists || ''),
    otherArtists: String(r.other_artists || ''),
    language: String(r.language),
    contentType: (r.content_type as ReleaseRecord['contentType']) || 'Original',
    primaryGenre: String(r.primary_genre),
    subGenre: String(r.sub_genre || ''),
    labelName: String(r.label_name || 'Damn Studios'),
    upc: String(r.upc || ''),
    contentId: Boolean(r.content_id),
    cLine: String(r.c_line),
    pLine: String(r.p_line),
    releaseDate: String(r.release_date),
    coverArtUrl: String(r.cover_art_url || '').startsWith('/api/art/') ? '' : String(r.cover_art_url || ''),
    thumbnailUrl: r.thumbnail_url ? String(r.thumbnail_url) : undefined,
    driveFileId: r.drive_file_id ? String(r.drive_file_id) : undefined,
    pitchingNote: String(r.pitching_note || ''),
    tracks: Array.isArray(r.tracks) ? (r.tracks as ReleaseRecord['tracks']) : [],
    status: (r.status as ReleaseRecord['status']) || 'Submitted',
    reviewerFeedback: String(r.reviewer_feedback || ''),
    submittedAt: String(r.submitted_at),
    updatedAt: String(r.updated_at),
  }));

  const statements: RoyaltyStatement[] = (statementsRes.data || []).map((r: Record<string, unknown>) => ({
    id: String(r.id),
    userId: String(r.user_id),
    releaseId: String(r.release_id || ''),
    releaseName: String(r.release_name),
    month: String(r.month),
    currency: r.currency === 'USD' ? 'USD' : 'INR',
    amount: Number(r.amount || 0),
    note: String(r.note || ''),
    createdAt: String(r.created_at),
  }));

  const payouts: PayoutRequest[] = (payoutsRes.data || []).map((r: Record<string, unknown>) => ({
    id: String(r.id),
    userId: String(r.user_id),
    artistName: String(r.artist_name),
    artistEmail: String(r.artist_email),
    method: r.method === 'Bank Transfer' ? 'Bank Transfer' : 'UPI',
    currency: r.currency === 'USD' ? 'USD' : 'INR',
    amount: Number(r.amount || 0),
    details: r.details as PayoutRequest['details'],
    status: (r.status as PayoutRequest['status']) || 'Pending',
    adminRemark: String(r.admin_remark || ''),
    transactionId: String(r.transaction_id || ''),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }));

  const carrierMappings: SpotifyMappingRequest[] = [];
  const carrierThumbs = new Map<string, CoverThumbCarrierPayload>();
  const carrierPlans = new Map<string, 'Free' | 'Pro'>();
  const carrierFileMeta = new Map<string, FileMetaCarrierPayload>();
  const carrierReleaseStatuses = new Map<string, ReleaseRecord['status']>();
  const carrierPearReviews = new Map<string, NonNullable<ReleaseRecord['pearCoverReview']>>();
  const carrierResubmitted = new Map<string, { resubmitted: boolean; resubmittedAt?: string }>();
  const tickets: SupportTicket[] = [];
  for (const r of ticketsRes.data || []) {
    const category = String((r as Record<string, unknown>).category || '');
    if (category === SPOTIFY_MAPPING_CARRIER_CATEGORY) {
      try {
        const parsed = JSON.parse(String((r as Record<string, unknown>).message || '{}')) as SpotifyMappingRequest;
        if (parsed && parsed.id) {
          carrierMappings.push(parsed);
          continue;
        }
      } catch {
        // Ignore malformed carrier row
      }
    }
    if (category === COVER_THUMB_CARRIER_CATEGORY) {
      try {
        const parsed = JSON.parse(String((r as Record<string, unknown>).message || '{}')) as CoverThumbCarrierPayload;
        if (parsed && parsed.releaseId) {
          carrierThumbs.set(parsed.releaseId, parsed);
          continue;
        }
      } catch {
        // Ignore malformed carrier row
      }
    }
    if (category === USER_PLAN_CARRIER_CATEGORY) {
      try {
        const parsed = JSON.parse(String((r as Record<string, unknown>).message || '{}')) as UserPlanCarrierPayload;
        if (parsed && parsed.userId && (parsed.plan === 'Pro' || parsed.plan === 'Free')) {
          carrierPlans.set(parsed.userId, parsed.plan);
          continue;
        }
      } catch {
        // Ignore malformed carrier row
      }
    }
    if (category === FILE_META_CARRIER_CATEGORY) {
      try {
        const parsed = JSON.parse(String((r as Record<string, unknown>).message || '{}')) as FileMetaCarrierPayload;
        if (parsed && parsed.fileId) {
          carrierFileMeta.set(parsed.fileId, parsed);
          continue;
        }
      } catch {
        // Ignore malformed carrier row
      }
    }
    if (category === RELEASE_STATUS_CARRIER_CATEGORY) {
      try {
        const parsed = JSON.parse(String((r as Record<string, unknown>).message || '{}')) as ReleaseStatusCarrierPayload;
        if (parsed && parsed.releaseId && parsed.status) {
          carrierReleaseStatuses.set(parsed.releaseId, parsed.status);
          continue;
        }
      } catch {
        // Ignore malformed carrier row
      }
    }
    if (category === PEAR_COVER_REVIEW_CARRIER_CATEGORY) {
      try {
        const parsed = JSON.parse(String((r as Record<string, unknown>).message || '{}')) as PearCoverReviewCarrierPayload;
        if (parsed && parsed.releaseId && parsed.review) {
          carrierPearReviews.set(parsed.releaseId, parsed.review);
          continue;
        }
      } catch {
        // Ignore malformed carrier row
      }
    }
    if (category === RELEASE_RESUBMITTED_CARRIER_CATEGORY) {
      try {
        const parsed = JSON.parse(String((r as Record<string, unknown>).message || '{}')) as ReleaseResubmittedCarrierPayload;
        if (parsed && parsed.releaseId && parsed.resubmitted) {
          carrierResubmitted.set(parsed.releaseId, {
            resubmitted: true,
            resubmittedAt: parsed.resubmittedAt,
          });
          continue;
        }
      } catch {
        // Ignore malformed carrier row
      }
    }
    tickets.push({
      id: String((r as Record<string, unknown>).id),
      userId: String((r as Record<string, unknown>).user_id),
      artistName: String((r as Record<string, unknown>).artist_name),
      artistEmail: String((r as Record<string, unknown>).artist_email),
      subject: String((r as Record<string, unknown>).subject),
      category,
      message: String((r as Record<string, unknown>).message),
      status: (r as Record<string, unknown>).status === 'Resolved' ? 'Resolved' : 'Pending',
      adminReply: String((r as Record<string, unknown>).admin_reply || ''),
      createdAt: String((r as Record<string, unknown>).created_at),
      updatedAt: String((r as Record<string, unknown>).updated_at),
    });
  }

  for (const u of users) {
    const carrierPlan = carrierPlans.get(u.id);
    if (carrierPlan) {
      u.plan = carrierPlan;
    }
  }

  for (const rel of releases) {
    const carrier = carrierThumbs.get(rel.id);
    if (carrier) {
      if (!rel.thumbnailUrl && carrier.thumbnailUrl) rel.thumbnailUrl = carrier.thumbnailUrl;
      if (!rel.driveFileId && carrier.driveFileId) rel.driveFileId = carrier.driveFileId;
      if (!rel.thumbnailFallbackUrl && carrier.thumbnailFallbackUrl) {
        rel.thumbnailFallbackUrl = carrier.thumbnailFallbackUrl;
      }
    }
    const carrierStatus = carrierReleaseStatuses.get(rel.id);
    if (carrierStatus === 'Processing' && rel.status === 'Submitted') {
      rel.status = 'Processing';
    }
    const carrierPear = carrierPearReviews.get(rel.id);
    if (carrierPear) {
      rel.pearCoverReview = carrierPear;
    }
    const carrierResub = carrierResubmitted.get(rel.id);
    if (carrierResub?.resubmitted) {
      rel.resubmitted = true;
      if (carrierResub.resubmittedAt) {
        rel.resubmittedAt = carrierResub.resubmittedAt;
      }
    }
  }

  const oacRequests: OACRequest[] = (oacRes.data || []).map((r: Record<string, unknown>) => ({
    id: String(r.id),
    userId: String(r.user_id),
    artistName: String(r.artist_name),
    legalName: String(r.legal_name),
    spotifyUrl: String(r.spotify_url),
    youtubeUrl: String(r.youtube_url),
    status: (r.status as OACRequest['status']) || 'Pending',
    adminNote: String(r.admin_note || ''),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }));

  const tableMappings: SpotifyMappingRequest[] = spotifyMissing
    ? []
    : (spotifyMappingsRes.data || []).map((r: Record<string, unknown>) => ({
        id: String(r.id),
        userId: String(r.user_id),
        registeredEmail: String(r.registered_email),
        songName: String(r.song_name),
        songUrl: String(r.song_url),
        isrc: String(r.isrc),
        spotifyArtistUrl: String(r.spotify_artist_url),
        artistName: String(r.artist_name),
        termsAccepted: r.terms_accepted !== false,
        status: (r.status as SpotifyMappingRequest['status']) || 'Pending',
        adminNote: String(r.admin_note || ''),
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      }));

  const spotifyMappingMap = new Map<string, SpotifyMappingRequest>();
  for (const m of carrierMappings) spotifyMappingMap.set(m.id, m);
  for (const m of tableMappings) spotifyMappingMap.set(m.id, m);
  const spotifyMappings = Array.from(spotifyMappingMap.values()).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  );

  const broadcasts: BroadcastMessage[] = (broadcastsRes.data || []).map((r: Record<string, unknown>) => ({
    id: String(r.id),
    title: String(r.title),
    message: String(r.message),
    severity: (r.severity as BroadcastMessage['severity']) || 'Info',
    targetUserId: r.target_user_id ? String(r.target_user_id) : null,
    targetName: String(r.target_name),
    createdBy: String(r.created_by),
    createdAt: String(r.created_at),
  }));

  const files: StoredFileMeta[] = (filesRes.data || []).map((r: Record<string, unknown>) => {
    const id = String(r.id);
    const carrier = carrierFileMeta.get(id);
    const safeFilename = (r.safe_filename ? String(r.safe_filename) : '') || carrier?.safeFilename || undefined;
    const rawKind = (r.kind ? String(r.kind) : '') || carrier?.kind || '';
    const kind = rawKind === 'cover' || rawKind === 'audio' ? rawKind : undefined;
    const publicUrl = (r.public_url ? String(r.public_url) : '') || carrier?.publicUrl || undefined;
    return {
      id,
      originalName: String(r.original_name),
      ...(safeFilename ? { safeFilename } : {}),
      mimeType: String(r.mime_type),
      diskName: String(r.storage_key),
      size: Number(r.size || 0),
      uploadedBy: String(r.uploaded_by),
      createdAt: String(r.created_at),
      provider:
        r.storage_provider === 'r2'
          ? 'r2'
          : r.storage_provider === 'supabase'
            ? 'supabase'
            : 'local',
      ...(kind ? { kind } : {}),
      ...(publicUrl ? { publicUrl } : {}),
    };
  });

  return {
    users,
    labels,
    artists,
    releases,
    statements,
    payouts,
    tickets,
    oacRequests,
    spotifyMappings,
    broadcasts,
    files,
  };
}

export function toSupabaseUserRow(u: StoredUser) {
  return {
    id: u.id,
    email: u.email.trim().toLowerCase(),
    name: u.name,
    stage_name: u.stageName,
    role: u.role,
    plan: (u.plan === 'Pro' ? 'Pro' : 'Free') as 'Free' | 'Pro',
    status: u.status,
    plan_start_date: u.planStartDate,
    plan_end_date: u.planEndDate,
    authorized_c_lines: u.authorizedCLines,
    authorized_p_lines: u.authorizedPLines,
    payout_details: u.payoutDetails,
    password_hash: u.passwordHash,
    created_at: u.createdAt,
  };
}

async function upsertUsersWithPlanFallback(sb: SupabaseClient, users: StoredUser[]): Promise<void> {
  if (users.length === 0) return;
  const rows = users.map(toSupabaseUserRow);
  const { error } = await sb.from('wavora_users').upsert(rows, { onConflict: 'id' });
  if (!error) {
    const planCarriers = users.map(toSupabaseUserPlanCarrierTicketRow);
    await sb.from('wavora_tickets').upsert(planCarriers, { onConflict: 'id' }).then(() => {});
    return;
  }
  if (isPlanCheckConstraintError(error)) {
    const freeRows = rows.map((row) => ({ ...row, plan: 'Free' as const }));
    const fallback = await sb.from('wavora_users').upsert(freeRows, { onConflict: 'id' });
    if (fallback.error) {
      throw new Error(`Supabase upsert wavora_users error: ${fallback.error.message}`);
    }
    const planCarriers = users.map(toSupabaseUserPlanCarrierTicketRow);
    const carrierRes = await sb.from('wavora_tickets').upsert(planCarriers, { onConflict: 'id' });
    if (carrierRes.error) {
      throw new Error(`Supabase plan carrier upsert error: ${carrierRes.error.message}`);
    }
    return;
  }
  throw new Error(`Supabase upsert wavora_users error: ${error.message}`);
}

export async function upsertUserToSupabase(u: StoredUser): Promise<void> {
  const sb = getSupabase();
  if (!sb) return;
  await upsertUsersWithPlanFallback(sb, [u]);
}

export type DbCollectionKey =
  | 'users'
  | 'labels'
  | 'artists'
  | 'releases'
  | 'statements'
  | 'payouts'
  | 'tickets'
  | 'oacRequests'
  | 'spotifyMappings'
  | 'broadcasts'
  | 'files';

function toSupabaseLabelRow(l: LabelRecord) {
  return {
    id: l.id,
    user_id: l.userId,
    name: l.name,
    owner_name: l.ownerName,
    is_global: l.isGlobal,
    created_at: l.createdAt,
  };
}

function toSupabaseArtistRow(a: ArtistProfile) {
  return {
    id: a.id,
    user_id: a.userId,
    name: a.name,
    spotify_url: a.spotifyUrl,
    apple_music_url: a.appleMusicUrl,
    instagram_url: a.instagramUrl,
    default_c_line: a.defaultCLine,
    default_p_line: a.defaultPLine,
    created_at: a.createdAt,
  };
}

function toSupabaseReleaseRow(r: ReleaseRecord) {
  return {
    id: r.id,
    user_id: r.userId,
    artist_email: r.artistEmail,
    release_name: r.releaseName,
    release_type: r.releaseType,
    main_artist: r.mainArtist,
    featured_artists: r.featuredArtists,
    other_artists: r.otherArtists,
    language: r.language,
    content_type: r.contentType,
    primary_genre: r.primaryGenre,
    sub_genre: r.subGenre,
    label_name: r.labelName,
    upc: r.upc,
    content_id: r.contentId,
    c_line: r.cLine,
    p_line: r.pLine,
    release_date: r.releaseDate,
    cover_art_url: r.coverArtUrl,
    thumbnail_url: r.thumbnailUrl || '',
    drive_file_id: r.driveFileId || '',
    pitching_note: r.pitchingNote,
    tracks: Array.isArray(r.tracks) ? r.tracks : [],
    status: r.status,
    reviewer_feedback: r.reviewerFeedback,
    submitted_at: r.submittedAt,
    updated_at: r.updatedAt,
  };
}

function toSupabaseStatementRow(s: RoyaltyStatement) {
  return {
    id: s.id,
    user_id: s.userId,
    release_id: s.releaseId,
    release_name: s.releaseName,
    month: s.month,
    currency: s.currency,
    amount: s.amount,
    note: s.note,
    created_at: s.createdAt,
  };
}

function toSupabasePayoutRow(p: PayoutRequest) {
  return {
    id: p.id,
    user_id: p.userId,
    artist_name: p.artistName,
    artist_email: p.artistEmail,
    method: p.method,
    currency: p.currency,
    amount: p.amount,
    details: p.details,
    status: p.status,
    admin_remark: p.adminRemark,
    transaction_id: p.transactionId,
    created_at: p.createdAt,
    updated_at: p.updatedAt,
  };
}

function toSupabaseTicketRow(t: SupportTicket) {
  return {
    id: t.id,
    user_id: t.userId,
    artist_name: t.artistName,
    artist_email: t.artistEmail,
    subject: t.subject,
    category: t.category,
    message: t.message,
    status: t.status,
    admin_reply: t.adminReply,
    created_at: t.createdAt,
    updated_at: t.updatedAt,
  };
}

function toSupabaseOacRow(o: OACRequest) {
  return {
    id: o.id,
    user_id: o.userId,
    artist_name: o.artistName,
    legal_name: o.legalName,
    spotify_url: o.spotifyUrl,
    youtube_url: o.youtubeUrl,
    status: o.status,
    admin_note: o.adminNote,
    created_at: o.createdAt,
    updated_at: o.updatedAt,
  };
}

function toSupabaseSpotifyMappingRow(m: SpotifyMappingRequest) {
  return {
    id: m.id,
    user_id: m.userId,
    registered_email: m.registeredEmail,
    song_name: m.songName,
    song_url: m.songUrl,
    isrc: m.isrc,
    spotify_artist_url: m.spotifyArtistUrl,
    artist_name: m.artistName,
    terms_accepted: m.termsAccepted,
    status: m.status,
    admin_note: m.adminNote,
    created_at: m.createdAt,
    updated_at: m.updatedAt,
  };
}

function toSupabaseSpotifyMappingCarrierTicketRow(m: SpotifyMappingRequest) {
  return {
    id: m.id,
    user_id: m.userId,
    artist_name: m.artistName,
    artist_email: m.registeredEmail,
    subject: `Spotify Mapping: ${m.songName}`,
    category: SPOTIFY_MAPPING_CARRIER_CATEGORY,
    message: JSON.stringify(m),
    status: m.status === 'Pending' ? 'Pending' : 'Resolved',
    admin_reply: m.adminNote,
    created_at: m.createdAt,
    updated_at: m.updatedAt,
  };
}

function toSupabaseBroadcastRow(b: BroadcastMessage) {
  return {
    id: b.id,
    title: b.title,
    message: b.message,
    severity: b.severity,
    target_user_id: b.targetUserId,
    target_name: b.targetName,
    created_by: b.createdBy,
    created_at: b.createdAt,
  };
}

function toSupabaseFileRow(f: StoredFileMeta) {
  return {
    id: f.id,
    original_name: f.originalName,
    safe_filename: f.safeFilename || '',
    mime_type: f.mimeType,
    storage_key: f.diskName,
    storage_provider: f.provider || 'local',
    size: f.size,
    uploaded_by: f.uploadedBy,
    kind: f.kind || '',
    public_url: f.publicUrl || '',
    created_at: f.createdAt,
  };
}

async function upsertTableRows(
  sb: SupabaseClient,
  table: string,
  rows: Record<string, unknown>[],
): Promise<void> {
  if (rows.length === 0) return;
  const { error } = await sb.from(table).upsert(rows, { onConflict: 'id' });
  if (error) {
    throw new Error(`Supabase upsert ${table} error: ${error.message}`);
  }
}

export async function pushDatabaseToSupabase(
  db: DatabaseState,
  tables?: DbCollectionKey[],
): Promise<void> {
  const sb = getSupabase();
  if (!sb) return;
  const includeAll = !tables || tables.length === 0;
  const want = (k: DbCollectionKey) => includeAll || tables!.includes(k);

  if (want('users')) {
    await upsertUsersWithPlanFallback(sb, db.users);
  }

  const tasks: Promise<void>[] = [];
  if (want('labels')) {
    tasks.push(upsertTableRows(sb, 'wavora_labels', db.labels.map(toSupabaseLabelRow)));
  }
  if (want('artists')) {
    tasks.push(upsertTableRows(sb, 'wavora_artists', db.artists.map(toSupabaseArtistRow)));
  }
  if (want('releases')) {
    const releaseRows = db.releases.map(toSupabaseReleaseRow);
    const thumbCarriers = db.releases
      .filter((r) => Boolean(r.thumbnailUrl || r.driveFileId || r.thumbnailFallbackUrl))
      .map(toSupabaseCoverThumbCarrierTicketRow);
    const pearCarriers = db.releases
      .filter((r) => Boolean(r.pearCoverReview))
      .map(toSupabasePearCoverReviewCarrierTicketRow);

    if (releaseRows.length > 0) {
      tasks.push(
        (async () => {
          let usedStatusFallback = false;
          let rowsToWrite: Record<string, unknown>[] = releaseRows;
          let { error } = await sb.from('wavora_releases').upsert(rowsToWrite, { onConflict: 'id' });
          if (error && isMissingReleaseThumbColumnError(error)) {
            rowsToWrite = rowsToWrite.map((row) => {
              const { thumbnail_url: _t, drive_file_id: _d, ...rest } = row;
              return rest;
            });
            ({ error } = await sb.from('wavora_releases').upsert(rowsToWrite, { onConflict: 'id' }));
          }
          if (error && isReleaseStatusCheckConstraintError(error)) {
            usedStatusFallback = true;
            rowsToWrite = rowsToWrite.map((row) =>
              row.status === 'Processing' ? { ...row, status: 'Submitted' } : row,
            );
            ({ error } = await sb.from('wavora_releases').upsert(rowsToWrite, { onConflict: 'id' }));
          }
          if (error) {
            throw new Error(`Supabase upsert wavora_releases error: ${error.message}`);
          }
          if (usedStatusFallback) {
            const statusCarriers = db.releases.map(toSupabaseReleaseStatusCarrierTicketRow);
            const sCarrierRes = await sb
              .from('wavora_tickets')
              .upsert(statusCarriers, { onConflict: 'id' });
            if (sCarrierRes.error) {
              console.warn('Supabase release status carrier upsert warning:', sCarrierRes.error.message);
            }
          } else {
            await sb
              .from('wavora_tickets')
              .delete()
              .eq('category', RELEASE_STATUS_CARRIER_CATEGORY)
              .then(() => {});
          }
          if (thumbCarriers.length > 0) {
            const carrierRes = await sb.from('wavora_tickets').upsert(thumbCarriers, { onConflict: 'id' });
            if (carrierRes.error) {
              console.warn('Supabase cover thumbnail carrier upsert warning:', carrierRes.error.message);
            }
          }
          if (pearCarriers.length > 0) {
            const pearRes = await sb.from('wavora_tickets').upsert(pearCarriers, { onConflict: 'id' });
            if (pearRes.error) {
              console.warn('Supabase pear cover review carrier upsert warning:', pearRes.error.message);
            }
          }
          const resubCarriers = db.releases
            .filter((r) => Boolean(r.resubmitted))
            .map(toSupabaseReleaseResubmittedCarrierTicketRow);
          const clearedResubIds = db.releases
            .filter((r) => !r.resubmitted)
            .map((r) => getReleaseResubmittedCarrierId(r.id));
          if (resubCarriers.length > 0) {
            const resubRes = await sb.from('wavora_tickets').upsert(resubCarriers, { onConflict: 'id' });
            if (resubRes.error) {
              console.warn('Supabase release resubmitted carrier upsert warning:', resubRes.error.message);
            }
            if (clearedResubIds.length > 0) {
              await sb
                .from('wavora_tickets')
                .delete()
                .in('id', clearedResubIds)
                .then(() => {});
            }
          } else {
            await sb
              .from('wavora_tickets')
              .delete()
              .eq('category', RELEASE_RESUBMITTED_CARRIER_CATEGORY)
              .then(() => {});
          }
        })(),
      );
    }
  }
  if (want('statements')) {
    tasks.push(upsertTableRows(sb, 'wavora_statements', db.statements.map(toSupabaseStatementRow)));
  }
  if (want('payouts')) {
    tasks.push(upsertTableRows(sb, 'wavora_payouts', db.payouts.map(toSupabasePayoutRow)));
  }
  if (want('tickets')) {
    tasks.push(upsertTableRows(sb, 'wavora_tickets', db.tickets.map(toSupabaseTicketRow)));
  }
  if (want('oacRequests')) {
    tasks.push(upsertTableRows(sb, 'wavora_oac_requests', db.oacRequests.map(toSupabaseOacRow)));
  }
  if (want('spotifyMappings')) {
    const rows = db.spotifyMappings.map(toSupabaseSpotifyMappingRow);
    if (rows.length > 0) {
      tasks.push(
        (async () => {
          const { error } = await sb
            .from('wavora_spotify_mappings')
            .upsert(rows, { onConflict: 'id' });
          if (error) {
            if (isMissingRelationError(error)) {
              const carrierRows = db.spotifyMappings.map(toSupabaseSpotifyMappingCarrierTicketRow);
              const fallback = await sb.from('wavora_tickets').upsert(carrierRows, { onConflict: 'id' });
              if (fallback.error) {
                throw new Error(`Supabase upsert wavora_tickets fallback error: ${fallback.error.message}`);
              }
              return;
            }
            throw new Error(`Supabase upsert wavora_spotify_mappings error: ${error.message}`);
          }
        })(),
      );
    }
  }
  if (want('broadcasts')) {
    tasks.push(upsertTableRows(sb, 'wavora_broadcasts', db.broadcasts.map(toSupabaseBroadcastRow)));
  }
  if (want('files')) {
    const fileRows = db.files.map(toSupabaseFileRow);
    const metaCarriers = db.files
      .filter((f) => Boolean(f.publicUrl || f.safeFilename || f.kind))
      .map(toSupabaseFileMetaCarrierTicketRow);

    if (fileRows.length > 0) {
      tasks.push(
        (async () => {
          const { error } = await sb.from('wavora_files').upsert(fileRows, { onConflict: 'id' });
          if (error) {
            if (isMissingFileMetaColumnError(error)) {
              const strippedRows = fileRows.map((row) => {
                const { safe_filename: _s, kind: _k, public_url: _p, ...rest } = row;
                return rest;
              });
              const fallback = await sb.from('wavora_files').upsert(strippedRows, { onConflict: 'id' });
              if (fallback.error) {
                throw new Error(`Supabase upsert wavora_files error: ${fallback.error.message}`);
              }
            } else {
              throw new Error(`Supabase upsert wavora_files error: ${error.message}`);
            }
          }
          if (metaCarriers.length > 0) {
            const carrierRes = await sb.from('wavora_tickets').upsert(metaCarriers, { onConflict: 'id' });
            if (carrierRes.error) {
              console.warn('Supabase file meta carrier upsert warning:', carrierRes.error.message);
            }
          }
        })(),
      );
    }
  }

  await Promise.all(tasks);
}

export async function deleteRowFromSupabase(table: string, id: string): Promise<void> {
  const sb = getSupabase();
  if (!sb) return;
  const { error } = await sb.from(table).delete().eq('id', id);
  if (error) {
    throw new Error(`Supabase delete ${table} error: ${error.message}`);
  }
}

export async function deleteRowsByColumnFromSupabase(
  table: string,
  column: string,
  value: string,
): Promise<void> {
  const sb = getSupabase();
  if (!sb) return;
  const { error } = await sb.from(table).delete().eq(column, value);
  if (error && !isMissingRelationError(error)) {
    throw new Error(`Supabase delete ${table}.${column} error: ${error.message}`);
  }
}

// ------------------------------------------------------------
// Cloudflare R2 (S3-compatible Object Storage)
// ------------------------------------------------------------
function getR2Env() {
  return {
    accountId: (process.env.R2_ACCOUNT_ID || '').trim(),
    accessKeyId: (process.env.R2_ACCESS_KEY_ID || '').trim(),
    secretAccessKey: (process.env.R2_SECRET_ACCESS_KEY || '').trim(),
    bucket: (process.env.R2_BUCKET_NAME || '').trim(),
    publicUrl: (process.env.R2_PUBLIC_URL || '').trim().replace(/\/+$/, ''),
  };
}

export function isR2Configured(): boolean {
  const r2 = getR2Env();
  return Boolean(r2.accountId && r2.accessKeyId && r2.secretAccessKey && r2.bucket);
}

export function getAllowedStorageOrigins(): string[] {
  const origins = new Set<string>();
  const r2Public = getR2Env().publicUrl;
  if (r2Public) {
    try {
      origins.add(new URL(r2Public).origin);
    } catch {
      // ignore invalid URL
    }
  }
  const sbUrl = getSupabaseEnv().url;
  if (sbUrl) {
    try {
      origins.add(new URL(sbUrl).origin);
    } catch {
      // ignore invalid URL
    }
  }
  return Array.from(origins);
}

let s3Client: S3Client | null = null;

function getR2Client(): S3Client | null {
  const r2 = getR2Env();
  if (!isR2Configured()) return null;
  if (!s3Client) {
    s3Client = new S3Client({
      region: 'auto',
      endpoint: `https://${r2.accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: r2.accessKeyId,
        secretAccessKey: r2.secretAccessKey,
      },
      requestChecksumCalculation: 'WHEN_REQUIRED',
      responseChecksumValidation: 'WHEN_REQUIRED',
    });
  }
  return s3Client;
}

export async function uploadBufferToR2(
  key: string,
  buffer: Buffer,
  contentType: string,
): Promise<string> {
  const client = getR2Client();
  const r2 = getR2Env();
  if (!client) {
    throw new Error('Cloudflare R2 is not configured.');
  }
  await client.send(
    new PutObjectCommand({
      Bucket: r2.bucket,
      Key: key,
      Body: buffer,
      ContentType: contentType,
    }),
  );
  return r2.publicUrl ? `${r2.publicUrl}/${key}` : '';
}

export async function getR2SignedDownloadUrl(
  key: string,
  downloadName?: string,
): Promise<string> {
  const client = getR2Client();
  const r2 = getR2Env();
  if (!client) {
    throw new Error('Cloudflare R2 is not configured.');
  }
  const command = new GetObjectCommand({
    Bucket: r2.bucket,
    Key: key,
    ...(downloadName
      ? { ResponseContentDisposition: `attachment; filename="${downloadName}"` }
      : {}),
  });
  return getSignedUrl(client, command, { expiresIn: 3600 });
}

export function getR2PublicUrlForKey(key: string): string {
  const { publicUrl } = getR2Env();
  return publicUrl && key ? `${publicUrl}/${key}` : '';
}

export async function getR2SignedUploadUrl(
  key: string,
  contentType: string,
): Promise<string> {
  const client = getR2Client();
  const r2 = getR2Env();
  if (!client) {
    throw new Error('Cloudflare R2 is not configured.');
  }
  const command = new PutObjectCommand({
    Bucket: r2.bucket,
    Key: key,
    ContentType: contentType,
  });
  return getSignedUrl(client, command, { expiresIn: 900 });
}

export async function createR2MultipartUpload(
  key: string,
  contentType: string,
): Promise<string> {
  const client = getR2Client();
  const r2 = getR2Env();
  if (!client) throw new Error('Cloudflare R2 is not configured.');
  const res = await client.send(
    new CreateMultipartUploadCommand({
      Bucket: r2.bucket,
      Key: key,
      ContentType: contentType,
    }),
  );
  if (!res.UploadId) {
    throw new Error('Failed to start multipart upload on Cloudflare R2.');
  }
  return res.UploadId;
}

export async function uploadR2MultipartPart(
  key: string,
  uploadId: string,
  partNumber: number,
  body: Buffer,
): Promise<string> {
  const client = getR2Client();
  const r2 = getR2Env();
  if (!client) throw new Error('Cloudflare R2 is not configured.');
  const res = await client.send(
    new UploadPartCommand({
      Bucket: r2.bucket,
      Key: key,
      UploadId: uploadId,
      PartNumber: partNumber,
      Body: body,
    }),
  );
  if (!res.ETag) {
    throw new Error(`Missing ETag for uploaded part ${partNumber}.`);
  }
  return res.ETag;
}

export async function completeR2MultipartUpload(
  key: string,
  uploadId: string,
  parts: Array<{ partNumber: number; eTag: string }>,
): Promise<string> {
  const client = getR2Client();
  const r2 = getR2Env();
  if (!client) throw new Error('Cloudflare R2 is not configured.');
  const sorted = [...parts].sort((a, b) => a.partNumber - b.partNumber);
  await client.send(
    new CompleteMultipartUploadCommand({
      Bucket: r2.bucket,
      Key: key,
      UploadId: uploadId,
      MultipartUpload: {
        Parts: sorted.map((p) => ({
          PartNumber: p.partNumber,
          ETag: p.eTag,
        })),
      },
    }),
  );
  return r2.publicUrl ? `${r2.publicUrl}/${key}` : '';
}

export async function abortR2MultipartUpload(
  key: string,
  uploadId: string,
): Promise<void> {
  const client = getR2Client();
  const r2 = getR2Env();
  if (!client) return;
  try {
    await client.send(
      new AbortMultipartUploadCommand({
        Bucket: r2.bucket,
        Key: key,
        UploadId: uploadId,
      }),
    );
  } catch {
    // Ignore abort cleanup failures
  }
}

export function extractR2KeyFromUrl(url: string): string | null {
  const clean = url.trim();
  if (!clean) return null;
  const { publicUrl } = getR2Env();
  if (publicUrl && clean.startsWith(`${publicUrl}/`)) {
    return decodeURIComponent(clean.slice(publicUrl.length + 1).split('?')[0]);
  }
  return null;
}

export async function deleteObjectFromR2(key: string): Promise<boolean> {
  const client = getR2Client();
  const r2 = getR2Env();
  if (!client || !key) return false;
  try {
    await client.send(
      new DeleteObjectCommand({
        Bucket: r2.bucket,
        Key: key,
      }),
    );
    return true;
  } catch (err) {
    console.error(`R2 delete error for key ${key}:`, err instanceof Error ? err.message : err);
    return false;
  }
}

// ------------------------------------------------------------
// Supabase Storage (Automatic Backup / Failover for Cloudflare R2)
// ------------------------------------------------------------
export const SUPABASE_STORAGE_MAX_BYTES = 50 * 1024 * 1024; // 50 MB Free-tier single-file cap

export function getSupabaseStorageBucket(): string {
  return (process.env.SUPABASE_STORAGE_BUCKET || 'wavora-free').trim();
}

export function isSupabaseStorageConfigured(): boolean {
  return isSupabaseConfigured() && Boolean(getSupabaseStorageBucket());
}

export function getSupabaseStoragePublicUrl(key: string): string {
  const sb = getSupabase();
  const bucket = getSupabaseStorageBucket();
  if (!sb || !bucket || !key) return '';
  const { data } = sb.storage.from(bucket).getPublicUrl(key);
  return data?.publicUrl || '';
}

export async function uploadBufferToSupabaseStorage(
  key: string,
  buffer: Buffer,
  contentType: string,
  upsert = false,
): Promise<string> {
  const sb = getSupabase();
  const bucket = getSupabaseStorageBucket();
  if (!sb || !bucket) {
    throw new Error('Supabase Storage is not configured.');
  }
  const { error } = await sb.storage.from(bucket).upload(key, buffer, {
    contentType,
    upsert,
  });
  if (error) {
    throw new Error(`Supabase Storage upload error: ${error.message}`);
  }
  return getSupabaseStoragePublicUrl(key);
}

export async function createSupabaseSignedUploadUrl(
  key: string,
): Promise<{ signedUrl: string; token: string; publicUrl: string }> {
  const sb = getSupabase();
  const bucket = getSupabaseStorageBucket();
  if (!sb || !bucket) {
    throw new Error('Supabase Storage is not configured.');
  }
  const { data, error } = await sb.storage.from(bucket).createSignedUploadUrl(key);
  if (error || !data?.signedUrl) {
    throw new Error(`Supabase signed upload URL error: ${error?.message || 'Unknown error'}`);
  }
  return {
    signedUrl: data.signedUrl,
    token: data.token,
    publicUrl: getSupabaseStoragePublicUrl(key),
  };
}

export async function getSupabaseSignedDownloadUrl(
  key: string,
  downloadName?: string,
): Promise<string> {
  const sb = getSupabase();
  const bucket = getSupabaseStorageBucket();
  if (!sb || !bucket) {
    throw new Error('Supabase Storage is not configured.');
  }
  const { data, error } = await sb.storage
    .from(bucket)
    .createSignedUrl(key, 3600, downloadName ? { download: downloadName } : undefined);
  if (error || !data?.signedUrl) {
    throw new Error(`Supabase signed download URL error: ${error?.message || 'Unknown error'}`);
  }
  return data.signedUrl;
}

export function extractSupabaseKeyFromUrl(url: string): string | null {
  const clean = url.trim();
  if (!clean) return null;
  const bucket = getSupabaseStorageBucket();
  const { url: supabaseUrl } = getSupabaseEnv();
  if (!bucket || !supabaseUrl) return null;
  try {
    const parsed = new URL(clean);
    const expectedOrigin = new URL(supabaseUrl).origin;
    if (parsed.origin !== expectedOrigin) return null;
    const escapedBucket = bucket.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const match = parsed.pathname.match(
      new RegExp(`^/storage/v1/object/(?:public|sign)/${escapedBucket}/(.+)$`),
    );
    if (!match || !match[1]) return null;
    return decodeURIComponent(match[1]);
  } catch {
    return null;
  }
}

export async function deleteObjectFromSupabaseStorage(key: string): Promise<boolean> {
  const sb = getSupabase();
  const bucket = getSupabaseStorageBucket();
  if (!sb || !bucket || !key) return false;
  try {
    const { error } = await sb.storage.from(bucket).remove([key]);
    if (error) {
      console.error(`Supabase Storage delete error for key ${key}:`, error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.error(
      `Supabase Storage delete error for key ${key}:`,
      err instanceof Error ? err.message : err,
    );
    return false;
  }
}

