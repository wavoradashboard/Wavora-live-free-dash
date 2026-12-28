import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  ArtistProfile,
  BroadcastMessage,
  LabelRecord,
  OACRequest,
  PayoutDetails,
  PayoutRequest,
  ReleaseRecord,
  RoyaltyStatement,
  SpotifyMappingRequest,
  SupportTicket,
  UserProfile,
} from '../src/types.ts';
import {
  isSupabaseConfigured,
  loadDatabaseFromSupabase,
  pushDatabaseToSupabase,
  type DbCollectionKey,
} from './cloud.ts';

export interface StoredUser extends UserProfile {
  passwordHash: string;
}

export interface StoredFileMeta {
  id: string;
  originalName: string;
  safeFilename?: string;
  mimeType: string;
  diskName: string;
  size: number;
  uploadedBy: string;
  createdAt: string;
  provider?: 'local' | 'r2' | 'supabase';
  kind?: 'cover' | 'audio';
  publicUrl?: string;
}

export interface DatabaseState {
  users: StoredUser[];
  releases: ReleaseRecord[];
  artists: ArtistProfile[];
  labels: LabelRecord[];
  statements: RoyaltyStatement[];
  payouts: PayoutRequest[];
  tickets: SupportTicket[];
  oacRequests: OACRequest[];
  spotifyMappings: SpotifyMappingRequest[];
  broadcasts: BroadcastMessage[];
  files: StoredFileMeta[];
}

const BASE_DATA_ROOT = process.env.VERCEL ? '/tmp/wavora' : process.cwd();
export const DATA_DIR = path.resolve(BASE_DATA_ROOT, 'data');
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const DB_PATH = path.join(DATA_DIR, 'db.json');

export const ADMIN_EMAILS = new Set([
  'admin@g.g',
  'admin@yume.fm',
]);

function ensureDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const SESSION_SECRET_PATH = path.join(DATA_DIR, '.session-secret');
let cachedSecret: string | null = null;

export function getSessionSecret(): string {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16) {
    return process.env.SESSION_SECRET;
  }
  if (cachedSecret) {
    return cachedSecret;
  }

  const stableParts = [
    process.env.SUPABASE_URL || '',
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || '',
    process.env.R2_SECRET_ACCESS_KEY || '',
    process.env.ADMIN_PASSWORD || '',
  ].filter(Boolean);

  if (stableParts.length > 0) {
    cachedSecret = crypto
      .createHash('sha256')
      .update(`wavora-live-session-v1:${stableParts.join('|')}`)
      .digest('hex');
    return cachedSecret;
  }

  try {
    ensureDirs();
    if (fs.existsSync(SESSION_SECRET_PATH)) {
      const saved = fs.readFileSync(SESSION_SECRET_PATH, 'utf8').trim();
      if (saved.length >= 32) {
        cachedSecret = saved;
        return cachedSecret;
      }
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(SESSION_SECRET_PATH, generated, 'utf8');
    cachedSecret = generated;
    return cachedSecret;
  } catch {
    cachedSecret = crypto.randomBytes(32).toString('hex');
    return cachedSecret;
  }
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(':');
  let salt = '';
  let expectedHex = '';
  if (parts.length === 3 && parts[0] === 'scrypt') {
    salt = parts[1];
    expectedHex = parts[2];
  } else if (parts.length === 2) {
    salt = parts[0];
    expectedHex = parts[1];
  } else {
    return false;
  }
  if (!salt || !expectedHex || !/^[0-9a-f]+$/i.test(expectedHex)) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function sanitizeUser(user: StoredUser): UserProfile {
  const { passwordHash: _passwordHash, ...profile } = user;
  return {
    ...profile,
    plan: user.plan === 'Pro' ? 'Pro' : 'Free',
    emailVerified: user.emailVerified ?? true,
  };
}

export function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}



function emptyPayout(holder = ''): PayoutDetails {
  return {
    preferredMethod: 'UPI',
    upiId: '',
    bankName: '',
    accountNumber: '',
    ifscCode: '',
    accountHolderName: holder,
  };
}

function createSeedDatabase(): DatabaseState {
  const adminId = 'usr_admin_yume';
  const minaId = 'usr_artist_mina';
  const kaitoId = 'usr_artist_kaito';
  const rheaId = 'usr_artist_rhea';

  const now = new Date();
  const isoDaysAgo = (days: number) =>
    new Date(now.getTime() - days * 86400_000).toISOString();
  const dateDaysAgo = (days: number) => isoDaysAgo(days).slice(0, 10);

  const users: StoredUser[] = [
    {
      id: adminId,
      email: (process.env.ADMIN_EMAIL || 'admin@g.g').trim().toLowerCase(),
      name: 'WAVORA Admin',
      stageName: 'WAVORA LIVE Ops',
      role: 'admin',
      plan: 'Free',
      status: 'approved',
      planStartDate: '2026-01-01',
      planEndDate: '2027-01-01',
      authorizedCLines: ['© 2026 Damn Studios', '© 2026 WAVORA LIVE'],
      authorizedPLines: ['℗ 2026 Damn Studios', '℗ 2026 WAVORA LIVE'],
      payoutDetails: emptyPayout('WAVORA Admin'),
      createdAt: isoDaysAgo(180),
      passwordHash: hashPassword(process.env.ADMIN_PASSWORD || '232323'),
    },
    {
      id: minaId,
      email: 'mina@yume.fm',
      name: 'Mina Sato',
      stageName: 'Mina Sato',
      role: 'artist',
      plan: 'Free',
      status: 'approved',
      planStartDate: '2026-03-10',
      planEndDate: '2027-03-10',
      authorizedCLines: ['© 2026 Damn Studios'],
      authorizedPLines: ['℗ 2026 Damn Studios'],
      payoutDetails: {
        preferredMethod: 'UPI',
        upiId: 'minasato@okaxis',
        bankName: 'HDFC Bank',
        accountNumber: '50100482910422',
        ifscCode: 'HDFC0001204',
        accountHolderName: 'Mina Sato',
      },
      createdAt: isoDaysAgo(92),
      passwordHash: hashPassword('YumeArtist2026!'),
    },
    {
      id: rheaId,
      email: 'rhea@yume.fm',
      name: 'Rhea Kapoor',
      stageName: 'Rhea Kapoor',
      role: 'artist',
      plan: 'Free',
      status: 'approved',
      planStartDate: '2026-05-01',
      planEndDate: '2027-05-01',
      authorizedCLines: ['© 2026 Kitehouse Records'],
      authorizedPLines: ['℗ 2026 Kitehouse Records'],
      payoutDetails: {
        preferredMethod: 'Bank Transfer',
        upiId: '',
        bankName: 'ICICI Bank',
        accountNumber: '002901849201',
        ifscCode: 'ICIC0000029',
        accountHolderName: 'Rhea Kapoor',
      },
      createdAt: isoDaysAgo(58),
      passwordHash: hashPassword('YumeArtist2026!'),
    },
    {
      id: kaitoId,
      email: 'kaito@yume.fm',
      name: 'Kaito Watanabe',
      stageName: 'Kaito Wave',
      role: 'artist',
      plan: 'Free',
      status: 'pending',
      planStartDate: dateDaysAgo(2),
      planEndDate: '2027-12-22',
      authorizedCLines: [],
      authorizedPLines: [],
      payoutDetails: emptyPayout('Kaito Watanabe'),
      createdAt: isoDaysAgo(2),
      passwordHash: hashPassword('YumeArtist2026!'),
    },
  ];

  const labels: LabelRecord[] = [
    {
      id: 'lbl_global_damn_studios',
      userId: null,
      name: 'Damn Studios',
      ownerName: 'Damn Studios',
      isGlobal: true,
      createdAt: isoDaysAgo(180),
    },
  ];

  const artists: ArtistProfile[] = [
    {
      id: 'art_mina',
      userId: minaId,
      name: 'Mina Sato',
      spotifyUrl: 'https://open.spotify.com/artist/mina-sato-example',
      appleMusicUrl: 'https://music.apple.com/artist/mina-sato/100001',
      instagramUrl: 'https://instagram.com/minasato.music',
      defaultCLine: '© 2026 Mina Sato Recordings',
      defaultPLine: '℗ 2026 Mina Sato Recordings',
      createdAt: isoDaysAgo(90),
    },
    {
      id: 'art_rhea',
      userId: rheaId,
      name: 'Rhea Kapoor',
      spotifyUrl: 'https://open.spotify.com/artist/rhea-kapoor-example',
      appleMusicUrl: 'https://music.apple.com/artist/rhea-kapoor/100002',
      instagramUrl: 'https://instagram.com/rheakapoor.wav',
      defaultCLine: '© 2026 Kitehouse Records',
      defaultPLine: '℗ 2026 Kitehouse Records',
      createdAt: isoDaysAgo(55),
    },
  ];

  const releases: ReleaseRecord[] = [
    {
      id: 'rel_midnight_lipstick',
      userId: minaId,
      artistEmail: 'mina@yume.fm',
      releaseName: 'Midnight Lipstick',
      releaseType: 'Single',
      mainArtist: 'Mina Sato',
      featuredArtists: 'Sora',
      otherArtists: '',
      language: 'English',
      contentType: 'Original',
      primaryGenre: 'Pop',
      subGenre: 'Dream Pop',
      labelName: 'Damn Studios',
      upc: '8904519200112',
      contentId: true,
      cLine: '© 2026 Mina Sato Recordings',
      pLine: '℗ 2026 Mina Sato Recordings',
      releaseDate: '2026-10-18',
      coverArtUrl: '',
      pitchingNote: 'Late-night synth pop focus track for editorial chill & dusk playlists.',
      status: 'Live',
      reviewerFeedback: 'Audio and metadata cleared cleanly. Delivered to partner stores.',
      submittedAt: isoDaysAgo(68),
      updatedAt: isoDaysAgo(64),
      tracks: [
        {
          id: 'trk_1',
          trackName: 'Midnight Lipstick',
          mainArtist: 'Mina Sato',
          featuredArtists: 'Sora',
          otherArtists: '',
          genre: 'Pop',
          subGenre: 'Dream Pop',
          language: 'English',
          producer: 'Kenji Mori',
          lyricist: 'Mina Sato',
          composer: 'Mina Sato, Kenji Mori',
          isrc: 'INYUM2600142',
          explicit: false,
          contentId: true,
          lyrics: 'Neon glass on rain-soaked avenues\nWhispered chords turning midnight plum\nEvery chorus lingers past the dawn\nHold the echo till the lights come on',
          audioUrl: '',
          audioFileName: 'Midnight_Lipstick_24bit.wav',
          driveLink: 'https://drive.google.com/file/d/example-midnight-lipstick',
        },
      ],
    },
    {
      id: 'rel_sunset_static',
      userId: minaId,
      artistEmail: 'mina@yume.fm',
      releaseName: 'Sunset Static',
      releaseType: 'EP',
      mainArtist: 'Mina Sato',
      featuredArtists: '',
      otherArtists: '',
      language: 'English',
      contentType: 'Original',
      primaryGenre: 'Electronic',
      subGenre: 'Lo-Fi Beats',
      labelName: 'Damn Studios',
      upc: '8904519200198',
      contentId: true,
      cLine: '© 2026 Damn Studios',
      pLine: '℗ 2026 Damn Studios',
      releaseDate: '2026-12-31',
      coverArtUrl: '',
      pitchingNote: 'Three-track warm cassette EP recorded analog in Kyoto.',
      status: 'Approved',
      reviewerFeedback: 'Stage 1 metadata audit passed. Ready to ship live on release schedule.',
      submittedAt: isoDaysAgo(14),
      updatedAt: isoDaysAgo(9),
      tracks: [
        {
          id: 'trk_2',
          trackName: 'Apricot Horizon',
          mainArtist: 'Mina Sato',
          featuredArtists: '',
          otherArtists: '',
          genre: 'Electronic',
          subGenre: 'Lo-Fi Beats',
          language: 'Instrumental',
          producer: 'Mina Sato',
          lyricist: 'Instrumental',
          composer: 'Mina Sato',
          isrc: 'INYUM2600201',
          explicit: false,
          contentId: true,
          lyrics: '[Instrumental]',
          audioUrl: '',
          audioFileName: 'Apricot_Horizon_Master.wav',
          driveLink: 'https://drive.google.com/file/d/example-apricot',
        },
        {
          id: 'trk_3',
          trackName: 'Tape Deck Reverie',
          mainArtist: 'Mina Sato',
          featuredArtists: '',
          otherArtists: '',
          genre: 'Electronic',
          subGenre: 'Lo-Fi Beats',
          language: 'Instrumental',
          producer: 'Mina Sato',
          lyricist: 'Instrumental',
          composer: 'Mina Sato',
          isrc: 'INYUM2600202',
          explicit: false,
          contentId: true,
          lyrics: '[Instrumental]',
          audioUrl: '',
          audioFileName: 'Tape_Deck_Reverie_Master.wav',
          driveLink: 'https://drive.google.com/file/d/example-tape-deck',
        },
      ],
    },
    {
      id: 'rel_neon_rain',
      userId: minaId,
      artistEmail: 'mina@yume.fm',
      releaseName: 'Neon Rain',
      releaseType: 'Single',
      mainArtist: 'Mina Sato',
      featuredArtists: '',
      otherArtists: '',
      language: 'Japanese',
      contentType: 'Original',
      primaryGenre: 'R&B',
      subGenre: 'Alt R&B',
      labelName: 'Mina Sato Recordings',
      upc: '',
      contentId: false,
      cLine: '© 2026 Mina Sato Recordings',
      pLine: '℗ 2026 Mina Sato Recordings',
      releaseDate: '2027-01-14',
      coverArtUrl: '',
      pitchingNote: 'Lead single for Q1 nocturnal showcase.',
      status: 'Submitted',
      reviewerFeedback: '',
      submittedAt: isoDaysAgo(2),
      updatedAt: isoDaysAgo(2),
      tracks: [
        {
          id: 'trk_4',
          trackName: 'Neon Rain',
          mainArtist: 'Mina Sato',
          featuredArtists: '',
          otherArtists: '',
          genre: 'R&B',
          subGenre: 'Alt R&B',
          language: 'Japanese',
          producer: 'Kenji Mori',
          lyricist: 'Mina Sato',
          composer: 'Mina Sato',
          isrc: 'INYUM2600288',
          explicit: false,
          contentId: false,
          lyrics: '静かな夜に溶ける声\n紫の空が光るまで',
          audioUrl: '',
          audioFileName: 'Neon_Rain_Final_24bit.wav',
          driveLink: 'https://drive.google.com/file/d/example-neon-rain',
        },
      ],
    },
    {
      id: 'rel_afterglow',
      userId: rheaId,
      artistEmail: 'rhea@yume.fm',
      releaseName: 'Afterglow Letters',
      releaseType: 'Single',
      mainArtist: 'Rhea Kapoor',
      featuredArtists: 'Arjun Dev',
      otherArtists: '',
      language: 'Hindi',
      contentType: 'Original',
      primaryGenre: 'Indie',
      subGenre: 'Indie Pop',
      labelName: 'Damn Studios',
      upc: '8904519200301',
      contentId: true,
      cLine: '© 2026 Kitehouse Records',
      pLine: '℗ 2026 Kitehouse Records',
      releaseDate: '2026-11-05',
      coverArtUrl: '',
      pitchingNote: 'Acoustic indie single suited for evening focus editorial playlists.',
      status: 'Live',
      reviewerFeedback: 'Verified WAV loudness and rights clearance. Live now.',
      submittedAt: isoDaysAgo(49),
      updatedAt: isoDaysAgo(44),
      tracks: [
        {
          id: 'trk_5',
          trackName: 'Afterglow Letters',
          mainArtist: 'Rhea Kapoor',
          featuredArtists: 'Arjun Dev',
          otherArtists: '',
          genre: 'Indie',
          subGenre: 'Indie Pop',
          language: 'Hindi',
          producer: 'Devansh Roy',
          lyricist: 'Rhea Kapoor',
          composer: 'Rhea Kapoor, Arjun Dev',
          isrc: 'INYUM2600177',
          explicit: false,
          contentId: true,
          lyrics: 'Sham ki khidki se aati roshni\nHar geet mein teri kahaani baki hai',
          audioUrl: '',
          audioFileName: 'Afterglow_Letters_Master.wav',
          driveLink: 'https://drive.google.com/file/d/example-afterglow',
        },
      ],
    },
  ];

  const statements: RoyaltyStatement[] = [
    {
      id: 'stmt_1',
      userId: minaId,
      releaseId: 'rel_midnight_lipstick',
      releaseName: 'Midnight Lipstick',
      month: '2026-10',
      currency: 'INR',
      amount: 14820.5,
      note: 'October streaming payout statement',
      createdAt: isoDaysAgo(32),
    },
    {
      id: 'stmt_2',
      userId: minaId,
      releaseId: 'rel_midnight_lipstick',
      releaseName: 'Midnight Lipstick',
      month: '2026-11',
      currency: 'INR',
      amount: 19430.0,
      note: 'November streaming & short-form statement',
      createdAt: isoDaysAgo(5),
    },
    {
      id: 'stmt_3',
      userId: minaId,
      releaseId: 'rel_midnight_lipstick',
      releaseName: 'Midnight Lipstick',
      month: '2026-11',
      currency: 'USD',
      amount: 162.4,
      note: 'International store royalty statement',
      createdAt: isoDaysAgo(4),
    },
    {
      id: 'stmt_4',
      userId: rheaId,
      releaseId: 'rel_afterglow',
      releaseName: 'Afterglow Letters',
      month: '2026-11',
      currency: 'INR',
      amount: 8740.0,
      note: 'November indie catalog settlement',
      createdAt: isoDaysAgo(6),
    },
  ];

  const payouts: PayoutRequest[] = [
    {
      id: 'pay_1',
      userId: minaId,
      artistName: 'Mina Sato',
      artistEmail: 'mina@yume.fm',
      method: 'UPI',
      currency: 'INR',
      amount: 10000,
      details: users[1].payoutDetails,
      status: 'Approved',
      adminRemark: 'Settled via IMPS',
      transactionId: 'UTR631094827104',
      createdAt: isoDaysAgo(24),
      updatedAt: isoDaysAgo(22),
    },
    {
      id: 'pay_2',
      userId: minaId,
      artistName: 'Mina Sato',
      artistEmail: 'mina@yume.fm',
      method: 'Bank Transfer',
      currency: 'INR',
      amount: 4500,
      details: users[1].payoutDetails,
      status: 'Pending',
      adminRemark: '',
      transactionId: '',
      createdAt: isoDaysAgo(2),
      updatedAt: isoDaysAgo(2),
    },
    {
      id: 'pay_3',
      userId: rheaId,
      artistName: 'Rhea Kapoor',
      artistEmail: 'rhea@yume.fm',
      method: 'Bank Transfer',
      currency: 'INR',
      amount: 5000,
      details: users[2].payoutDetails,
      status: 'Pending',
      adminRemark: '',
      transactionId: '',
      createdAt: isoDaysAgo(1),
      updatedAt: isoDaysAgo(1),
    },
  ];

  const tickets: SupportTicket[] = [
    {
      id: 'tkt_1',
      userId: minaId,
      artistName: 'Mina Sato',
      artistEmail: 'mina@yume.fm',
      subject: 'Update release date for Sunset Static EP',
      category: 'Release Metadata',
      message: 'Could we lock the global drop time for Sunset Static to 00:00 local time on December 31?',
      status: 'Resolved',
      adminReply: 'Updated to local midnight scheduling across partner stores.',
      createdAt: isoDaysAgo(11),
      updatedAt: isoDaysAgo(9),
    },
    {
      id: 'tkt_2',
      userId: rheaId,
      artistName: 'Rhea Kapoor',
      artistEmail: 'rhea@yume.fm',
      subject: 'Spotify Canvas aspect ratio question',
      category: 'Editorial & Assets',
      message: 'Confirming if 9:16 MP4 artwork should be uploaded separately after going live.',
      status: 'Pending',
      adminReply: '',
      createdAt: isoDaysAgo(1),
      updatedAt: isoDaysAgo(1),
    },
  ];

  const oacRequests: OACRequest[] = [
    {
      id: 'oac_1',
      userId: minaId,
      artistName: 'Mina Sato',
      legalName: 'Mina Sato',
      spotifyUrl: 'https://open.spotify.com/artist/mina-sato-example',
      youtubeUrl: 'https://youtube.com/@minasatomusic',
      status: 'Pending',
      adminNote: '',
      createdAt: isoDaysAgo(4),
      updatedAt: isoDaysAgo(4),
    },
  ];

  const broadcasts: BroadcastMessage[] = [
    {
      id: 'brd_1',
      title: 'Year-End Release Cutoff Dates',
      message: 'Submit releases at least 10 days before your target drop date so the 10-day release review clears smoothly for Spotify, Apple Music, YouTube & Amazon Music.',
      severity: 'Info',
      targetUserId: null,
      targetName: 'Everyone',
      createdBy: 'WAVORA LIVE',
      createdAt: isoDaysAgo(7),
    },
    {
      id: 'brd_2',
      title: 'November Statements Posted',
      message: 'Your November INR and USD royalty statements for Midnight Lipstick are now available under Revenue Reports.',
      severity: 'Success',
      targetUserId: minaId,
      targetName: 'Mina Sato',
      createdBy: 'WAVORA LIVE',
      createdAt: isoDaysAgo(3),
    },
  ];

  const spotifyMappings: SpotifyMappingRequest[] = [];

  return {
    users,
    releases,
    artists,
    labels,
    statements,
    payouts,
    tickets,
    oacRequests,
    spotifyMappings,
    broadcasts,
    files: [],
  };
}

let cachedDb: DatabaseState | null = null;
let lastFreshReadAt = 0;
const READ_FRESH_TTL_MS = 2000;
let pendingSync: Promise<void> = Promise.resolve();
let mutationSeq = 0;
let inFlightRead: { seq: number; promise: Promise<DatabaseState> } | null = null;

function persistLocalSnapshot(db: DatabaseState): void {
  ensureDirs();
  cachedDb = db;
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_PATH);
}

function ensureGlobalLabel(db: DatabaseState): boolean {
  const hasDamnStudios = db.labels.some(
    (l) => l.name.toLowerCase() === 'damn studios',
  );
  if (hasDamnStudios) return false;
  db.labels = [
    {
      id: 'lbl_global_damn_studios',
      userId: null,
      name: 'Damn Studios',
      ownerName: 'Damn Studios',
      isGlobal: true,
      createdAt: new Date().toISOString(),
    },
    ...db.labels.filter((l) => l.isGlobal),
  ];
  return true;
}

export function readDb(): DatabaseState {
  if (cachedDb) return cachedDb;
  ensureDirs();
  if (!fs.existsSync(DB_PATH)) {
    const seed = createSeedDatabase();
    writeDb(seed);
    return seed;
  }
  const raw = fs.readFileSync(DB_PATH, 'utf8');
  const parsed = JSON.parse(raw) as DatabaseState;
  if (!Array.isArray(parsed.spotifyMappings)) {
    parsed.spotifyMappings = [];
  }
  if (ensureGlobalLabel(parsed)) {
    writeDb(parsed);
  }
  cachedDb = parsed;
  return cachedDb;
}

export function setCachedDb(db: DatabaseState, markFresh = true): void {
  cachedDb = db;
  if (markFresh) {
    lastFreshReadAt = Date.now();
  }
}

export function flushDbSync(): Promise<void> {
  return pendingSync;
}

async function fetchRemoteWithRetry(): Promise<DatabaseState | null> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await loadDatabaseFromSupabase();
    } catch (err) {
      lastError = err;
      if (attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 180));
      }
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error('Unable to read from Supabase database.');
}

/**
 * Always reads fresh authoritative state from Supabase (when configured),
 * coalescing concurrent reads in the same tick and reusing a 2s window
 * invalidated immediately on any write so cold starts and parallel boot requests stay fast.
 */
export async function readFreshDb(): Promise<DatabaseState> {
  await pendingSync.catch(() => {});

  if (!isSupabaseConfigured()) {
    return readDb();
  }

  if (cachedDb && Date.now() - lastFreshReadAt < READ_FRESH_TTL_MS) {
    return cachedDb;
  }

  const seqAtStart = mutationSeq;
  if (inFlightRead && inFlightRead.seq === seqAtStart) {
    return inFlightRead.promise;
  }

  const loadPromise = (async () => {
    const remote = await fetchRemoteWithRetry();
    if (remote && remote.users.length > 0) {
      const addedLabel = ensureGlobalLabel(remote);
      persistLocalSnapshot(remote);
      lastFreshReadAt = Date.now();
      if (addedLabel) {
        await pushDatabaseToSupabase(remote, ['labels']).catch(() => {});
      }
      return remote;
    }
    const localSeed = readDb();
    await pushDatabaseToSupabase(localSeed);
    lastFreshReadAt = Date.now();
    return localSeed;
  })();

  inFlightRead = { seq: seqAtStart, promise: loadPromise };
  try {
    return await loadPromise;
  } finally {
    if (inFlightRead?.promise === loadPromise) {
      inFlightRead = null;
    }
  }
}

async function pushWithRetry(db: DatabaseState, tables?: DbCollectionKey[]): Promise<void> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await pushDatabaseToSupabase(db, tables);
      return;
    } catch (err) {
      lastError = err;
      if (attempt === 0) {
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error('Failed to save changes to Supabase database.');
}

/**
 * Persists changes locally and awaits authoritative Supabase upsert before resolving.
 */
export async function commitDb(
  db: DatabaseState,
  tables?: DbCollectionKey[],
): Promise<void> {
  mutationSeq += 1;
  inFlightRead = null;
  lastFreshReadAt = 0;
  persistLocalSnapshot(db);

  if (!isSupabaseConfigured()) {
    return;
  }

  const writeJob = pendingSync
    .catch(() => {})
    .then(() => pushWithRetry(db, tables));

  pendingSync = writeJob.catch((err) => {
    console.error('Supabase sync error:', err instanceof Error ? err.message : err);
  });

  await writeJob;
  lastFreshReadAt = Date.now();
}

export function saveLocalSnapshot(db: DatabaseState): void {
  mutationSeq += 1;
  inFlightRead = null;
  lastFreshReadAt = 0;
  persistLocalSnapshot(db);
}

export function writeDb(db: DatabaseState): void {
  mutationSeq += 1;
  inFlightRead = null;
  lastFreshReadAt = 0;
  persistLocalSnapshot(db);
  if (isSupabaseConfigured()) {
    const syncJob = pushDatabaseToSupabase(db).catch((err) => {
      console.error('Supabase background sync error:', err instanceof Error ? err.message : err);
    });
    pendingSync = pendingSync.catch(() => {}).then(() => syncJob);
  }
}
