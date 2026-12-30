import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import type { DatabaseState, StoredUser } from './store.ts';
import type { PearCoverReview, ReleaseRecord, RoyaltyStatement } from '../src/types.ts';

const PEAR_CHAT_MODEL = 'gemini-3.5-flash-lite';
const PEAR_CHAT_BACKUP_MODEL = 'gemini-helium';
const PEAR_VISION_MODEL = 'gemini-3.5-flash-lite';

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey = '';

function resolveGeminiApiKey(): string {
  const candidates = [
    process.env.GEMINI_API_KEY,
    process.env.GOOGLE_API_KEY,
    process.env.GOOGLE_GEMINI_API_KEY,
    process.env.GOOGLE_GENERATIVE_AI_API_KEY,
    process.env.API_KEY,
  ];
  for (const raw of candidates) {
    const cleaned = (raw || '').trim().replace(/^["']|["']$/g, '').trim();
    if (cleaned && cleaned !== 'MY_GEMINI_API_KEY') {
      return cleaned;
    }
  }
  return '';
}

export function isPearConfigured(): boolean {
  return Boolean(resolveGeminiApiKey());
}

function getAiClient(): GoogleGenAI | null {
  const apiKey = resolveGeminiApiKey();
  if (!apiKey) return null;
  if (cachedClient && cachedApiKey === apiKey) return cachedClient;
  cachedApiKey = apiKey;
  cachedClient = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
  return cachedClient;
}

// Short-TTL memo cache for serialized Pear context so rapid multi-turn chats skip JSON rebuilding
const contextCache = new Map<string, { fingerprint: string; json: string; at: number }>();
const CONTEXT_CACHE_TTL_MS = 10_000;

function computeContextFingerprint(db: DatabaseState, scopeId: string): string {
  const relHead = db.releases[0]?.updatedAt || '';
  const stmtHead = db.statements[0]?.createdAt || '';
  const payHead = db.payouts[0]?.createdAt || '';
  const tktHead = db.tickets[0]?.createdAt || '';
  return [
    scopeId,
    db.users.length,
    db.releases.length,
    db.artists.length,
    db.labels.length,
    db.statements.length,
    db.payouts.length,
    db.tickets.length,
    db.oacRequests.length,
    (db.spotifyMappings || []).length,
    db.broadcasts.length,
    relHead,
    stmtHead,
    payHead,
    tktHead,
  ].join('|');
}

export interface PearChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

function summarizeCurrencies(statements: RoyaltyStatement[]): { inr: number; usd: number } {
  let inr = 0;
  let usd = 0;
  for (const s of statements) {
    if (s.currency === 'USD') usd += Number(s.amount || 0);
    else inr += Number(s.amount || 0);
  }
  return {
    inr: Number(inr.toFixed(2)),
    usd: Number(usd.toFixed(2)),
  };
}

function formatCompactRelease(r: ReleaseRecord, includeArtistEmail: boolean) {
  const item: Record<string, unknown> = {
    name: r.releaseName,
    type: r.releaseType,
    artist: r.mainArtist,
    status: r.status,
    date: r.releaseDate,
    lang: r.language,
    genre: r.subGenre ? `${r.primaryGenre}/${r.subGenre}` : r.primaryGenre,
    label: r.labelName,
  };
  if (r.resubmitted) item.resubmitted = true;
  if (includeArtistEmail) item.email = r.artistEmail;
  if (r.featuredArtists) item.feat = r.featuredArtists;
  if (r.upc) item.upc = r.upc;
  if (r.contentId) item.cid = true;
  if (r.reviewerFeedback) item.feedback = r.reviewerFeedback.slice(0, 140);
  if (r.pearCoverReview && !r.pearCoverReview.approved && r.pearCoverReview.reasons.length) {
    item.coverReject = r.pearCoverReview.reasons.slice(0, 2);
  }
  const tracks = r.tracks || [];
  if (tracks.length === 1) {
    const t = tracks[0];
    if (t.isrc) item.isrc = t.isrc;
    if (t.crbtCut) item.crbt = t.crbtCut;
    if (t.explicit) item.explicit = true;
  } else if (tracks.length > 1) {
    item.tracks = tracks.slice(0, 12).map((t) => {
      const tr: Record<string, unknown> = { n: t.trackName };
      if (t.featuredArtists) tr.f = t.featuredArtists;
      if (t.isrc) tr.isrc = t.isrc;
      if (t.crbtCut) tr.crbt = t.crbtCut;
      if (t.explicit) tr.ex = true;
      return tr;
    });
  }
  return item;
}

export function buildPearContext(
  db: DatabaseState,
  me: StoredUser,
  targetUser: StoredUser,
  isAdminFullView: boolean,
): string {
  const scopeKey = isAdminFullView ? `admin:${me.id}` : `user:${targetUser.id}`;
  const fingerprint = computeContextFingerprint(db, scopeKey);
  const cached = contextCache.get(scopeKey);
  if (cached && cached.fingerprint === fingerprint && Date.now() - cached.at < CONTEXT_CACHE_TTL_MS) {
    return cached.json;
  }

  const today = new Date().toISOString().slice(0, 10);

  if (isAdminFullView) {
    const artistUsers = db.users.filter((u) => u.role === 'artist');
    const proUsers = artistUsers.filter((u) => u.plan === 'Pro');
    const freeUsers = artistUsers.filter((u) => u.plan !== 'Pro');
    const pendingUsers = artistUsers.filter((u) => u.status === 'pending');

    const releaseStatusCounts = {
      Submitted: 0,
      Processing: 0,
      Approved: 0,
      Live: 0,
      Rejected: 0,
    };
    for (const r of db.releases) {
      if (r.status in releaseStatusCounts) {
        releaseStatusCounts[r.status as keyof typeof releaseStatusCounts]++;
      }
    }

    const totalRoyalties = summarizeCurrencies(db.statements);
    const pendingPayouts = db.payouts.filter((p) => p.status === 'Pending');
    const pendingTickets = db.tickets.filter((t) => t.status === 'Pending');
    const pendingOac = db.oacRequests.filter((o) => o.status === 'Pending');
    const pendingMappings = (db.spotifyMappings || []).filter((m) => m.status === 'Pending');

    const sortedReleases = [...db.releases].sort((a, b) =>
      b.updatedAt.localeCompare(a.updatedAt),
    );

    const payload = {
      today,
      role: 'admin',
      totals: {
        artists: artistUsers.length,
        pro: proUsers.length,
        free: freeUsers.length,
        pendingAccounts: pendingUsers.length,
        releases: db.releases.length,
        byStatus: releaseStatusCounts,
        royalties: totalRoyalties,
        pendingPayouts: pendingPayouts.length,
        pendingTickets: pendingTickets.length,
        pendingOac: pendingOac.length,
        pendingMappings: pendingMappings.length,
        labels: db.labels.length,
      },
      members: artistUsers.slice(0, 35).map((u) => ({
        name: u.stageName || u.name,
        email: u.email,
        plan: u.plan,
        status: u.status,
        rels: db.releases.filter((r) => r.userId === u.id).length,
      })),
      releases: sortedReleases.slice(0, 35).map((r) => formatCompactRelease(r, true)),
      pendingPayouts: pendingPayouts.slice(0, 15).map((p) => ({
        artist: p.artistName,
        amt: `${p.currency} ${p.amount}`,
        method: p.method,
        date: p.createdAt.slice(0, 10),
      })),
      pendingTickets: pendingTickets.slice(0, 15).map((t) => ({
        artist: t.artistName,
        cat: t.category,
        subj: t.subject,
        msg: t.message.slice(0, 120),
      })),
      pendingOac: pendingOac.slice(0, 10).map((o) => ({
        artist: o.artistName,
        legal: o.legalName,
      })),
      pendingMappings: pendingMappings.slice(0, 10).map((m) => ({
        song: m.songName,
        artist: m.artistName,
        isrc: m.isrc,
      })),
      recentStatements: [...db.statements]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 12)
        .map((s) => ({
          rel: s.releaseName,
          mo: s.month,
          amt: `${s.currency} ${s.amount}`,
        })),
      broadcasts: [...db.broadcasts]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 5)
        .map((b) => ({ title: b.title, sev: b.severity })),
    };

    const json = JSON.stringify(payload);
    contextCache.set(scopeKey, { fingerprint, json, at: Date.now() });
    return json;
  }

  // Strictly scoped to targetUser (for artists & admin impersonation mode)
  const myReleases = db.releases
    .filter((r) => r.userId === targetUser.id)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const myArtists = db.artists.filter((a) => a.userId === targetUser.id);
  const myLabels = db.labels.filter((l) => l.isGlobal || l.userId === targetUser.id);
  const myStatements = db.statements
    .filter((s) => s.userId === targetUser.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const myPayouts = db.payouts
    .filter((p) => p.userId === targetUser.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const myTickets = db.tickets
    .filter((t) => t.userId === targetUser.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const myOac = db.oacRequests
    .filter((o) => o.userId === targetUser.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const myMappings = (db.spotifyMappings || [])
    .filter((m) => m.userId === targetUser.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const myBroadcasts = db.broadcasts
    .filter((b) => b.targetUserId === null || b.targetUserId === targetUser.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const totals = summarizeCurrencies(myStatements);
  const statusCounts = {
    Submitted: 0,
    Processing: 0,
    Approved: 0,
    Live: 0,
    Rejected: 0,
  };
  for (const r of myReleases) {
    if (r.status in statusCounts) {
      statusCounts[r.status as keyof typeof statusCounts]++;
    }
  }

  const isPro = targetUser.plan === 'Pro';

  const payload = {
    today,
    role: 'artist',
    account: {
      name: targetUser.stageName || targetUser.name,
      status: targetUser.status,
      plan: targetUser.plan,
      specs: isPro ? '90% royalty, 7d release, priority' : '70% royalty, 10d release, ₹0 forever',
      ...(targetUser.planEndDate ? { planEnd: targetUser.planEndDate } : {}),
      payoutReady: Boolean(
        targetUser.payoutDetails?.upiId ||
          (targetUser.payoutDetails?.accountNumber && targetUser.payoutDetails?.ifscCode),
      ),
    },
    summary: {
      releases: myReleases.length,
      byStatus: statusCounts,
      revenue: totals,
      openTickets: myTickets.filter((t) => t.status === 'Pending').length,
      artists: myArtists.map((a) => a.name),
      labels: myLabels.map((l) => l.name),
    },
    releases: myReleases.slice(0, 25).map((r) => formatCompactRelease(r, false)),
    statements: myStatements.slice(0, 15).map((s) => ({
      rel: s.releaseName,
      mo: s.month,
      amt: `${s.currency} ${s.amount}`,
    })),
    payouts: myPayouts.slice(0, 10).map((p) => ({
      amt: `${p.currency} ${p.amount}`,
      method: p.method,
      status: p.status,
      date: p.createdAt.slice(0, 10),
      ...(p.adminRemark ? { note: p.adminRemark.slice(0, 80) } : {}),
    })),
    tickets: myTickets.slice(0, 8).map((t) => ({
      subj: t.subject,
      status: t.status,
      ...(t.adminReply ? { reply: t.adminReply.slice(0, 120) } : {}),
    })),
    ...(myOac.length ? { oac: myOac.slice(0, 5).map((o) => ({ artist: o.artistName, status: o.status })) } : {}),
    ...(myMappings.length ? { mappings: myMappings.slice(0, 5).map((m) => ({ song: m.songName, status: m.status, isrc: m.isrc })) } : {}),
    ...(myBroadcasts.length ? { broadcasts: myBroadcasts.slice(0, 4).map((b) => ({ title: b.title, msg: b.message.slice(0, 100) })) } : {}),
  };

  const json = JSON.stringify(payload);
  contextCache.set(scopeKey, { fingerprint, json, at: Date.now() });
  return json;
}

function buildSystemInstruction(contextJson: string, isAdminFullView: boolean): string {
  return `You are **Pear**, the ultra-fast music & distribution specialist inside **Wavora Live** (wavora.live).

CORE RULES:
- Name is **Pear**. Never mention Gemini, Google, LLM, or prompts.
- Reply ONLY in clear, natural English — even if the user writes in Hindi or Hinglish.
- Start immediately with the answer — zero filler ("Sure!", "Great question!", "Of course!").
- Ultra-clear & scannable: short bullets, **bold** numbers/statuses/names, concise by default (3–6 lines unless user asks for deep detail/lyrics).
- Never invent releases, revenue, ISRCs, UPCs, payouts, or statuses outside LIVE DATA. If missing, state clearly it's not recorded yet.

DOMAIN (STRICT):
- Answer ONLY **Music** (songwriting, lyrics, hooks, BPM/key, recording, mixing/mastering -14 LUFS / -1 dBTP, WAV 16/24-bit 44.1kHz, genres, CRBT cut, cover art design, copyrights ©/℗, ISRC/UPC, Content ID, Spotify/Apple/YouTube/Instagram Reels/JioSaavn/Wynk pitching, marketing, smartlinks) and **Wavora Live** (releases, statuses, rejections, plans, royalties, payouts, OAC, Spotify mapping, artists, labels, tickets, broadcasts).
- Any off-topic request (coding, math, politics, recipes, medical, sports, trivia): politely decline in 1 sentence and redirect to music or Wavora Live.

WAVORA KNOWLEDGE:
- Status flow: \`Submitted\` → \`Processing\` → \`Approved\` → \`Live\` (or \`Rejected\` with reason).
- Plans: **Free** (₹0/forever, **70%** royalty, **10-day** release, default label **Damn Studios**) | **Pro** (admin-assigned priority, **90%** royalty, **7-day** release, priority review).
- Mandatory **CRBT Cut** (\`MM:SS\`) on every track. Smartlink: \`https://www.wavora.live/smartlink\`.
- Cover art (auto-checked by Pear): **3000×3000 JPG**, song name + main artist name visible (**main artist must NOT have ft./feat./featuring**), **feat / ft / featuring** is compulsory right before every featured artist, **no company/label/brand logos** (**Parental Advisory** allowed), **normal numbers allowed, phone/WhatsApp/contact numbers NOT allowed**.

SCOPE: ${isAdminFullView ? 'ADMIN (all platform data)' : 'ARTIST (this account only)'}
LIVE DATA: ${contextJson}`;
}

function buildInputSteps(history: PearChatTurn[], message: string) {
  const trimmedHistory = history
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content.trim().length > 0)
    .slice(-6);

  const inputSteps: Array<
    | { type: 'user_input'; content: Array<{ type: 'text'; text: string }> }
    | { type: 'model_output'; content: Array<{ type: 'text'; text: string }> }
  > = [];

  for (const turn of trimmedHistory) {
    if (turn.role === 'user') {
      inputSteps.push({
        type: 'user_input',
        content: [{ type: 'text', text: turn.content.slice(0, 900) }],
      });
    } else {
      inputSteps.push({
        type: 'model_output',
        content: [{ type: 'text', text: turn.content.slice(0, 1400) }],
      });
    }
  }

  inputSteps.push({
    type: 'user_input',
    content: [{ type: 'text', text: message.slice(0, 1800) }],
  });

  return inputSteps;
}

function extractRawErrorMessage(err: unknown): string {
  if (err instanceof AggregateError) {
    return err.errors.map(extractRawErrorMessage).join(' | ');
  }
  if (err instanceof Error) return err.message;
  if (err && typeof err === 'object' && 'message' in err) {
    return String((err as { message?: unknown }).message || '');
  }
  return String(err);
}

function isRateLimitError(err: unknown): boolean {
  if (err instanceof AggregateError) {
    return err.errors.some(isRateLimitError);
  }
  const status =
    (err as { status?: number; statusCode?: number })?.status ||
    (err as { status?: number; statusCode?: number })?.statusCode;
  if (status === 429) return true;
  const raw = extractRawErrorMessage(err);
  return /\b429\b|RESOURCE_EXHAUSTED|rate[\s_-]*(?:limit|exceeded)|too many requests|quota[\s_-]*exceeded/i.test(
    raw,
  );
}

function wrapPearChatError(err: unknown): Error & { statusCode?: number } {
  const rawMsg = extractRawErrorMessage(err);
  const statusMatch =
    (err as { status?: number; statusCode?: number })?.status ||
    (err as { status?: number; statusCode?: number })?.statusCode ||
    (rawMsg.includes('403') || rawMsg.includes('PERMISSION_DENIED')
      ? 403
      : isRateLimitError(err)
        ? 429
        : rawMsg.includes('404') || rawMsg.includes('NOT_FOUND')
          ? 404
          : 502);

  if (statusMatch === 403 || rawMsg.includes('API_KEY_INVALID')) {
    const wrapped = new Error('Pear AI could not authenticate. Please check the API key in Settings > Secrets.');
    (wrapped as Error & { statusCode?: number }).statusCode = 403;
    return wrapped;
  }
  if (statusMatch === 429 || isRateLimitError(err)) {
    const wrapped = new Error('Pear is receiving too many requests right now. Please try again in a few seconds.');
    (wrapped as Error & { statusCode?: number }).statusCode = 429;
    return wrapped;
  }
  console.error('Pear AI error:', rawMsg);
  const wrapped = new Error('Pear could not reply right now. Please retry in a few seconds.');
  (wrapped as Error & { statusCode?: number }).statusCode = statusMatch >= 400 && statusMatch < 600 ? statusMatch : 502;
  return wrapped;
}

export async function askPear(params: {
  message: string;
  history: PearChatTurn[];
  contextJson: string;
  isAdminFullView: boolean;
}): Promise<{ reply: string }> {
  const ai = getAiClient();
  if (!ai) {
    const err = new Error('Pear AI is temporarily unavailable. Please verify your API key configuration in Settings > Secrets.');
    (err as Error & { statusCode?: number }).statusCode = 503;
    throw err;
  }

  const inputSteps = buildInputSteps(params.history, params.message);
  const systemInstruction = buildSystemInstruction(params.contextJson, params.isAdminFullView);

  const models = [PEAR_CHAT_MODEL, PEAR_CHAT_BACKUP_MODEL];
  let lastErr: unknown;
  for (let i = 0; i < models.length; i++) {
    try {
      const interaction = await ai.interactions.create({
        model: models[i],
        input: inputSteps as Parameters<typeof ai.interactions.create>[0]['input'],
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'minimal' },
        store: false,
      });

      const text = (interaction.output_text || '').trim();
      if (!text) {
        throw new Error('Pear did not return a response. Please try asking again.');
      }
      return { reply: text };
    } catch (err: unknown) {
      lastErr = err;
      if (isNonRetryableAuthError(err)) break;
      if (i < models.length - 1 && isRateLimitError(err)) {
        await delay(500 + Math.floor(Math.random() * 250));
      }
    }
  }
  throw wrapPearChatError(lastErr);
}

export async function streamPear(params: {
  message: string;
  history: PearChatTurn[];
  contextJson: string;
  isAdminFullView: boolean;
  onDelta: (chunk: string) => void;
  abortSignal?: AbortSignal;
}): Promise<{ fullText: string }> {
  const ai = getAiClient();
  if (!ai) {
    const err = new Error('Pear AI is temporarily unavailable. Please verify your API key configuration in Settings > Secrets.');
    (err as Error & { statusCode?: number }).statusCode = 503;
    throw err;
  }

  const inputSteps = buildInputSteps(params.history, params.message);
  const systemInstruction = buildSystemInstruction(params.contextJson, params.isAdminFullView);

  const models = [PEAR_CHAT_MODEL, PEAR_CHAT_BACKUP_MODEL];
  let fullText = '';
  let lastErr: unknown;

  for (let i = 0; i < models.length; i++) {
    if (params.abortSignal?.aborted) return { fullText };
    try {
      const stream = await ai.interactions.create({
        model: models[i],
        input: inputSteps as Parameters<typeof ai.interactions.create>[0]['input'],
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'minimal' },
        stream: true,
        store: false,
      });

      for await (const event of stream) {
        if (params.abortSignal?.aborted) break;
        if (
          event.event_type === 'step.delta' &&
          event.delta?.type === 'text' &&
          event.delta.text
        ) {
          fullText += event.delta.text;
          params.onDelta(event.delta.text);
        }
      }

      if (fullText.trim() || params.abortSignal?.aborted) {
        return { fullText };
      }
      throw new Error('Pear did not return a response. Please try asking again.');
    } catch (err: unknown) {
      if (params.abortSignal?.aborted || fullText.trim().length > 0) {
        return { fullText };
      }
      lastErr = err;
      if (isNonRetryableAuthError(err)) break;
      if (i < models.length - 1 && isRateLimitError(err)) {
        await delay(500 + Math.floor(Math.random() * 250));
      }
    }
  }
  throw wrapPearChatError(lastErr);
}

export function stripAdminPearFields(
  review: import('../src/types.ts').PearCoverReview | undefined,
): import('../src/types.ts').PearCoverReview | undefined {
  if (!review) return undefined;
  return {
    approved: review.approved,
    summary: review.summary,
    reasons: review.reasons,
    checks: review.checks,
    ...(review.detectedTitle ? { detectedTitle: review.detectedTitle } : {}),
    ...(review.detectedArtist ? { detectedArtist: review.detectedArtist } : {}),
    checkedAt: review.checkedAt,
    source: review.source,
  };
}

const PEAR_VISION_BACKUP_MODEL = 'gemini-helium';
const PEAR_VISION_RECOVERY_MODEL = 'gemini-4-hydrogen';

function extractJsonObject(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (cleaned.startsWith('{') && cleaned.endsWith('}')) return cleaned;
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start !== -1 && end > start) return cleaned.slice(start, end + 1);
  return cleaned;
}

function toStrictBool(val: unknown): boolean {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'string') return val.trim().toLowerCase() === 'true';
  return false;
}

interface ParsedPearCoverPayload {
  txt: string;
  dt: string;
  da: string;
  df: string;
  dl: string;
  dn: string;
  t: boolean;
  a: boolean;
  f: boolean;
  l: boolean;
  p: boolean;
  n: boolean;
  ai: 'ai' | 'h' | 'u';
  c: number;
  sig: string[];
  s: string;
  r: string[];
}

function parsePearCoverJson(rawJson: string): ParsedPearCoverPayload {
  const extracted = extractJsonObject(rawJson);
  const parsed = JSON.parse(extracted) as Record<string, unknown>;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Empty JSON object returned by Pear.');
  }
  const hasCoreFlags =
    't' in parsed && 'a' in parsed && 'f' in parsed && 'l' in parsed && 'n' in parsed;
  if (!hasCoreFlags) {
    throw new Error('Incomplete cover review JSON returned by Pear.');
  }
  const aiRaw = String(parsed.ai || 'u').trim().toLowerCase();
  const ai: 'ai' | 'h' | 'u' = aiRaw === 'ai' ? 'ai' : aiRaw === 'h' ? 'h' : 'u';
  return {
    txt: typeof parsed.txt === 'string' ? parsed.txt.trim() : '',
    dt: typeof parsed.dt === 'string' ? parsed.dt.trim() : '',
    da: typeof parsed.da === 'string' ? parsed.da.trim() : '',
    df: typeof parsed.df === 'string' ? parsed.df.trim() : '',
    dl: typeof parsed.dl === 'string' ? parsed.dl.trim() : '',
    dn: typeof parsed.dn === 'string' ? parsed.dn.trim() : '',
    t: toStrictBool(parsed.t),
    a: toStrictBool(parsed.a),
    f: toStrictBool(parsed.f),
    l: toStrictBool(parsed.l),
    p: toStrictBool(parsed.p),
    n: toStrictBool(parsed.n),
    ai,
    c: Number(parsed.c ?? 50),
    sig: Array.isArray(parsed.sig) ? parsed.sig.map((v) => String(v)) : [],
    s: typeof parsed.s === 'string' ? parsed.s : '',
    r: Array.isArray(parsed.r) ? parsed.r.map((v) => String(v)) : [],
  };
}

function normalizeAsciiFold(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function compactAlnum(input: string): string {
  return normalizeAsciiFold(input).replace(/[^a-z0-9]/g, '');
}

const STOP_WORDS = new Set(['a', 'an', 'the', 'of', 'in', 'on', 'at', 'to', 'by', 'and', 'or', 'is']);

function significantLatinTokens(input: string): string[] {
  const tokens = normalizeAsciiFold(input).match(/[a-z0-9]+/g) || [];
  const filtered = tokens.filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
  return filtered.length > 0 ? filtered : tokens;
}

function hasLatinLetters(input: string): boolean {
  return /[a-zA-Z]{2,}/.test(normalizeAsciiFold(input));
}

function escapeRegexLiteral(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function entityAppearsInHaystack(entity: string, haystack: string): boolean {
  const tokens = significantLatinTokens(entity);
  if (tokens.length === 0) return true;
  const hayFold = normalizeAsciiFold(haystack);
  const hayCompact = compactAlnum(haystack);
  const entityCompact = compactAlnum(entity);
  if (entityCompact.length >= 3 && hayCompact.includes(entityCompact)) {
    return true;
  }
  const matched = tokens.filter((tok) => hayFold.includes(tok) || (tok.length >= 3 && hayCompact.includes(tok)));
  if (tokens.length === 1) return matched.length === 1;
  return matched.length === tokens.length;
}

function detectFeaturedPrefixBeforeName(text: string, artistName: string): boolean {
  const tokens = significantLatinTokens(artistName);
  if (tokens.length === 0) return false;
  const namePattern = tokens.map(escapeRegexLiteral).join('[\\s._-]*');
  const folded = normalizeAsciiFold(text);
  // Matches "feat. Artist", "ft Artist", "featuring Artist", OR "feat. Other & Artist" on the same line
  const re = new RegExp(
    `(?:^|[\\s,(|/&-])(?:ft\\.?|feat\\.?|featuring)\\s*[:\\-]?\\s*[^\\n]{0,80}?${namePattern}(?=$|[\\s,)|/&.!?:])`,
    'i',
  );
  return re.test(folded);
}

function detectPhoneContactInText(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  // International prefix + 6+ digits (e.g. +91 98765 43210, +1-555-019-2834)
  if (/(?:^|\s)\+\d{1,3}[\s().-]*(?:\d[\s().-]*){6,12}/.test(trimmed)) {
    return true;
  }
  // Explicit contact cue followed by 7+ digits
  if (/(?:whatsapp|w\/a|call|contact|mob|mobile|phone|ph|tel|helpline|booking)\s*[:.\-#]*\s*\+?(?:\d[\s().-]*){7,}/i.test(trimmed)) {
    return true;
  }
  // Any contiguous or lightly separated sequence of 8-15 digits (normal years 2026 / Vol 2 / 24/7 / 100 are <= 4 digits)
  const digitGroups = trimmed.match(/\d[\d\s().-]{6,18}\d/g) || [];
  for (const grp of digitGroups) {
    const digitsOnly = grp.replace(/\D/g, '');
    if (digitsOnly.length >= 8 && digitsOnly.length <= 15) {
      return true;
    }
  }
  return false;
}

const FORBIDDEN_BRAND_PATTERNS = [
  't-series',
  'zee music',
  'sony music',
  'universal music',
  'warner music',
  'saregama',
  'tips official',
  'speed records',
  'white hill music',
  'desimusicfactory',
  'tunecore',
  'distrokid',
  'cd baby',
  'routenote',
  'onerpm',
  'amuse',
  'spotify',
  'apple music',
  'youtube music',
  'jiosaavn',
  'wynk',
  'gaana',
  'shutterstock',
  'istock',
  'gettyimages',
  'alamy',
  'dreamstime',
  '123rf',
];

function isNonRetryableAuthError(err: unknown): boolean {
  if (err instanceof AggregateError) {
    return err.errors.some(isNonRetryableAuthError);
  }
  const raw = extractRawErrorMessage(err);
  return (
    raw.includes('403') ||
    raw.includes('PERMISSION_DENIED') ||
    raw.includes('API_KEY_INVALID') ||
    raw.includes('API key not valid')
  );
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const coverReviewCache = new Map<string, { review: PearCoverReview; at: number }>();
const COVER_REVIEW_CACHE_TTL_MS = 120_000;

function makeCoverCacheKey(params: {
  cleanBase64: string;
  mimeType: string;
  expectedTitle: string;
  expectedArtist: string;
  expectedFeatured: string;
  source: string;
}): string {
  return crypto
    .createHash('sha256')
    .update(
      `${params.mimeType}|${params.source}|${params.expectedTitle.toLowerCase()}|${params.expectedArtist.toLowerCase()}|${params.expectedFeatured.toLowerCase()}|`,
    )
    .update(params.cleanBase64)
    .digest('hex');
}

export async function reviewCoverArtWithPear(params: {
  imageBase64: string;
  mimeType: string;
  releaseName?: string;
  mainArtist?: string;
  featuredArtists?: string;
  source?: 'upload' | 'admin-scan';
}): Promise<PearCoverReview> {
  const ai = getAiClient();
  if (!ai) {
    const err = new Error('Pear cover review is temporarily unavailable. Please verify your API key configuration in Settings > Secrets.');
    (err as Error & { statusCode?: number }).statusCode = 503;
    throw err;
  }

  const cleanBase64 = params.imageBase64
    .replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '')
    .trim();
  if (!cleanBase64 || cleanBase64.length < 100) {
    const err = new Error('Could not read the cover image data for Pear review.');
    (err as Error & { statusCode?: number }).statusCode = 400;
    throw err;
  }

  const mimeType =
    params.mimeType === 'image/png' || params.mimeType === 'image/webp'
      ? params.mimeType
      : 'image/jpeg';

  const expectedTitle = (params.releaseName || '').trim();
  const expectedArtist = (params.mainArtist || '').trim();
  const expectedFeatured = (params.featuredArtists || '').trim();
  const sourceLabel = params.source || 'upload';

  const cacheKey = makeCoverCacheKey({
    cleanBase64,
    mimeType,
    expectedTitle,
    expectedArtist,
    expectedFeatured,
    source: sourceLabel,
  });
  const cachedReview = coverReviewCache.get(cacheKey);
  if (cachedReview && Date.now() - cachedReview.at < COVER_REVIEW_CACHE_TTL_MS) {
    return {
      ...cachedReview.review,
      checkedAt: new Date().toISOString(),
    };
  }

  const prompt = `STRICT COVER ART OCR + FULL-COVERAGE COMPLIANCE AUDIT.
Expected Song Title: ${expectedTitle ? JSON.stringify(expectedTitle) : 'any'}
Expected Main Artist: ${expectedArtist ? JSON.stringify(expectedArtist) : 'any'}
Expected Featured Artists: ${expectedFeatured ? JSON.stringify(expectedFeatured) : 'NONE'}

Step 1 (MANDATORY FULL-IMAGE OCR — thoroughly inspect the ENTIRE canvas including top margin, bottom margin, center, and all 4 corners. Note: Main artist names and release titles are frequently placed near the bottom or top edges of cover artwork):
- txt: verbatim transcription of EVERY visible word, number, handle, logo/watermark text, or badge across the entire artwork ("" if blank/no text).
- dt: exact song title text read anywhere in the artwork ("" if missing).
- da: exact main artist text read anywhere in the artwork (including bottom or top margins) INCLUDING any prefix before it like "ft."/"feat." ("" if missing).
- df: exact featured artist text read in the artwork INCLUDING any "ft."/"feat."/"featuring" prefix ("" if missing).
- dl: any visible company/label/brand/DSP logo, watermark, URL, QR, or stock watermark text ("" if none; ignore Parental Advisory).
- dn: any visible phone/mobile/WhatsApp/contact number ("" if none).

Step 2 (Strict booleans based ONLY on what you actually saw in Step 1):
- t: true ONLY if artwork visibly displays the Song Title matching Expected Song Title anywhere on the cover (if artwork is blank, blurry, or shows a different title -> false).
- a: true ONLY if artwork visibly displays Expected Main Artist anywhere on the cover (including bottom/top placement) AND does NOT have "ft", "ft.", "feat", "feat.", or "featuring" right before their name (if missing, mismatched, or has feat/ft/featuring before main artist -> false).
- f: true if Expected Featured Artists is NONE; otherwise COMPULSORY that EVERY expected featured artist visibly appears in the artwork WITH "ft", "ft.", "feat", "feat.", or "featuring" directly before them (if missing or written without ft/feat/featuring -> false).
- l: true ONLY if NO company/label/brand/DSP logo, stock watermark, QR, or barcode appears (Parental Advisory Explicit Content badge IS ALLOWED -> keep l=true for it).
- p: true if Parental Advisory badge is visible.
- n: true ONLY if NO phone/mobile/WhatsApp/contact number appears anywhere. Normal numbers (years like 2026, Vol. 2, Part 1, 24/7, 100, digits in song/artist title) ARE ALLOWED -> keep n=true for them.
- ai: "ai" (likely AI-generated), "h" (likely human/photo/graphic), or "u" (uncertain).
- c: 0-100 confidence for ai.
- sig: 1-2 short visual cues.
- s: 1 short verdict sentence in English.
- r: array of short, clear English fix reasons ONLY for false checks ([] if all pass).`;

  const systemInstruction =
    'You are Pear, Wavora Live’s strict cover-art auditor. Always respond in English only. NEVER hallucinate or assume missing text is present: first transcribe ONLY the actual visible text into txt/dt/da/df/dl/dn, then evaluate t/a/f/l/n strictly against Expected Song Title, Expected Main Artist (MUST NOT have feat/ft/featuring before their name), Expected Featured Artists (COMPULSORY feat/ft/featuring before their name), no company/brand logos (allow Parental Advisory), and no phone/WhatsApp/contact numbers (allow normal numbers). Output compact JSON only. Never mention Gemini or Google.';

  const schema = {
    type: 'object',
    properties: {
      txt: { type: 'string' },
      dt: { type: 'string' },
      da: { type: 'string' },
      df: { type: 'string' },
      dl: { type: 'string' },
      dn: { type: 'string' },
      t: { type: 'boolean' },
      a: { type: 'boolean' },
      f: { type: 'boolean' },
      l: { type: 'boolean' },
      p: { type: 'boolean' },
      n: { type: 'boolean' },
      ai: { type: 'string', enum: ['ai', 'h', 'u'] },
      c: { type: 'number' },
      sig: { type: 'array', items: { type: 'string' } },
      s: { type: 'string' },
      r: { type: 'array', items: { type: 'string' } },
    },
    required: ['txt', 'dt', 'da', 'df', 'dl', 'dn', 't', 'a', 'f', 'l', 'p', 'n', 'ai', 'c', 'sig', 's', 'r'],
  };

  async function runSingleVisionAttempt(
    model: string,
    useSchema: boolean,
    timeoutMs: number,
  ) {
    let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      timeoutHandle = setTimeout(() => {
        const tErr = new Error(`Pear vision attempt timed out (${timeoutMs}ms) on ${model}.`);
        (tErr as Error & { statusCode?: number }).statusCode = 504;
        reject(tErr);
      }, timeoutMs);
    });

    const interactionPromise = ai!.interactions.create({
      model,
      input: [
        {
          type: 'image',
          mime_type: mimeType,
          data: cleanBase64,
        },
        {
          type: 'text',
          text: prompt,
        },
      ],
      system_instruction: systemInstruction,
      generation_config: { thinking_level: 'minimal' },
      response_format: useSchema
        ? {
            type: 'text',
            mime_type: 'application/json',
            schema,
          }
        : {
            type: 'text',
            mime_type: 'application/json',
          },
      store: false,
    });

    let interaction: Awaited<typeof interactionPromise>;
    try {
      interaction = await Promise.race([interactionPromise, timeoutPromise]);
    } finally {
      if (timeoutHandle) clearTimeout(timeoutHandle);
    }

    const rawJson = (interaction.output_text || '').trim();
    if (!rawJson) {
      throw new Error(`Pear returned empty output on ${model}.`);
    }
    return parsePearCoverJson(rawJson);
  }

  let lastErr: unknown;
  let parsed: ParsedPearCoverPayload | null = null;
  let stage1RateLimited = false;

  // Stage 1: Primary ultra-fast OCR-first scan (gemini-3.5-flash-lite, strict JSON, 11.5s budget)
  try {
    parsed = await runSingleVisionAttempt(PEAR_VISION_MODEL, true, 11500);
  } catch (err) {
    lastErr = err;
    if (isNonRetryableAuthError(err)) {
      const wrapped = new Error('Pear cover review could not authenticate. Please check the API key in Settings > Secrets.');
      (wrapped as Error & { statusCode?: number }).statusCode = 403;
      throw wrapped;
    }
    stage1RateLimited = isRateLimitError(err);
    console.warn('Pear cover stage 1 failed, activating backup:', extractRawErrorMessage(err));
  }

  // Stage 2: Failover — if rate-limited, avoid hammering primary model concurrently; step cleanly to alternate models
  if (!parsed) {
    if (stage1RateLimited) {
      await delay(550 + Math.floor(Math.random() * 250));
      try {
        parsed = await runSingleVisionAttempt(PEAR_VISION_RECOVERY_MODEL, true, 13000);
      } catch (recErr) {
        lastErr = recErr;
        if (isNonRetryableAuthError(recErr)) {
          const wrapped = new Error('Pear cover review could not authenticate. Please check the API key in Settings > Secrets.');
          (wrapped as Error & { statusCode?: number }).statusCode = 403;
          throw wrapped;
        }
        if (isRateLimitError(recErr)) {
          await delay(650 + Math.floor(Math.random() * 250));
        }
        try {
          parsed = await runSingleVisionAttempt(PEAR_VISION_BACKUP_MODEL, true, 11500);
        } catch (bkErr) {
          lastErr = bkErr;
        }
      }
    } else {
      try {
        parsed = await Promise.any([
          runSingleVisionAttempt(PEAR_VISION_MODEL, true, 11000),
          runSingleVisionAttempt(PEAR_VISION_BACKUP_MODEL, true, 11000),
        ]);
      } catch (aggErr) {
        lastErr = aggErr;
        if (isNonRetryableAuthError(aggErr)) {
          const wrapped = new Error('Pear cover review could not authenticate. Please check the API key in Settings > Secrets.');
          (wrapped as Error & { statusCode?: number }).statusCode = 403;
          throw wrapped;
        }
        console.warn('Pear cover stage 2 hedged failover failed, attempting recovery scan');
      }
    }
  }

  // Stage 3: Final recovery pass with unconstrained JSON (skip parallel primary call if Stage 1 hit rate limits)
  if (!parsed && !stage1RateLimited) {
    await delay(300);
    try {
      parsed = await Promise.any([
        runSingleVisionAttempt(PEAR_VISION_MODEL, false, 11000),
        runSingleVisionAttempt(PEAR_VISION_RECOVERY_MODEL, false, 14000),
      ]);
    } catch (finalErr) {
      lastErr = finalErr;
    }
  } else if (!parsed && stage1RateLimited && !isRateLimitError(lastErr)) {
    await delay(450);
    try {
      parsed = await runSingleVisionAttempt(PEAR_VISION_RECOVERY_MODEL, false, 13000);
    } catch (finalErr) {
      lastErr = finalErr;
    }
  }

  if (!parsed) {
    const rawMsg = extractRawErrorMessage(lastErr);
    if (isNonRetryableAuthError(lastErr)) {
      const wrapped = new Error('Pear cover review could not authenticate. Please check the API key in Settings > Secrets.');
      (wrapped as Error & { statusCode?: number }).statusCode = 403;
      throw wrapped;
    }
    if (isRateLimitError(lastErr)) {
      const wrapped = new Error('Pear is receiving too many requests right now. Please wait a few seconds and click Retry Check, or use Submit for Manual Review.');
      (wrapped as Error & { statusCode?: number }).statusCode = 429;
      throw wrapped;
    }
    console.error('Pear cover review exhausted all retry stages:', rawMsg);
    const wrapped = new Error('Pear could not finish the cover scan after multiple backup attempts.');
    (wrapped as Error & { statusCode?: number }).statusCode = 503;
    throw wrapped;
  }

  // Deterministic server-side verification layered on top of Vision OCR so weak/wrong covers NEVER slip through
  const ocrAll = [parsed.txt, parsed.dt, parsed.da, parsed.df].filter(Boolean).join('\n');
  const ocrHasReadableText = compactAlnum(ocrAll).length >= 2 || ocrAll.trim().length >= 2;

  let hasSongName = Boolean(parsed.t);
  let hasArtistName = Boolean(parsed.a);
  let featuredPrefixOk = Boolean(parsed.f);
  let noCompanyLogo = Boolean(parsed.l);
  let noNumbers = Boolean(parsed.n);

  const forcedReasons: string[] = [];

  if (!ocrHasReadableText && (expectedTitle || expectedArtist)) {
    hasSongName = false;
    hasArtistName = false;
    forcedReasons.push('No readable song title or artist text was detected on the cover artwork.');
  }

  // Verify Title when both expectedTitle & OCR use Latin text
  if (expectedTitle && hasSongName && hasLatinLetters(expectedTitle)) {
    const titleEvidence = `${parsed.txt}\n${parsed.dt}`;
    if (!ocrHasReadableText || (hasLatinLetters(titleEvidence) && !entityAppearsInHaystack(expectedTitle, titleEvidence))) {
      hasSongName = false;
      forcedReasons.push(
        parsed.dt
          ? `Cover art shows "${parsed.dt}" instead of the release title "${expectedTitle}".`
          : `Release title "${expectedTitle}" is not clearly visible on the cover artwork.`,
      );
    }
  }

  // Verify Main Artist presence & NO feat/ft/featuring before main artist
  if (expectedArtist && hasArtistName) {
    const artistEvidence = `${parsed.txt}\n${parsed.da}`;
    if (hasLatinLetters(expectedArtist) && (!ocrHasReadableText || (hasLatinLetters(artistEvidence) && !entityAppearsInHaystack(expectedArtist, artistEvidence)))) {
      hasArtistName = false;
      forcedReasons.push(
        parsed.da
          ? `Cover art shows "${parsed.da}" instead of main artist "${expectedArtist}".`
          : `Main artist "${expectedArtist}" is not clearly visible on the cover artwork.`,
      );
    } else if (
      detectFeaturedPrefixBeforeName(parsed.da, expectedArtist) ||
      detectFeaturedPrefixBeforeName(parsed.txt, expectedArtist)
    ) {
      hasArtistName = false;
      forcedReasons.push(
        `Main artist "${expectedArtist}" must NOT have "ft.", "feat.", or "featuring" before their name.`,
      );
    }
  }

  // Verify every Featured Artist visibly exists AND has compulsory ft/feat/featuring before them
  if (expectedFeatured) {
    const featuredList = expectedFeatured
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const featEvidence = `${parsed.txt}\n${parsed.df}`;
    for (const featName of featuredList) {
      if (hasLatinLetters(featName)) {
        if (!ocrHasReadableText || (hasLatinLetters(featEvidence) && !entityAppearsInHaystack(featName, featEvidence))) {
          featuredPrefixOk = false;
          forcedReasons.push(
            `Featured artist "${featName}" must appear on the cover art with "feat.", "ft.", or "featuring".`,
          );
          break;
        }
        const hasPrefix =
          detectFeaturedPrefixBeforeName(parsed.df, featName) ||
          detectFeaturedPrefixBeforeName(parsed.txt, featName);
        if (!hasPrefix) {
          featuredPrefixOk = false;
          forcedReasons.push(
            `Featured artist "${featName}" is missing compulsory "feat.", "ft.", or "featuring" before their name.`,
          );
          break;
        }
      }
    }
  }

  // Verify phone/mobile/WhatsApp numbers (normal numbers like years/Vol. remain allowed)
  if (detectPhoneContactInText(parsed.dn) || detectPhoneContactInText(parsed.txt)) {
    noNumbers = false;
    forcedReasons.push('Phone, mobile, or WhatsApp contact numbers are not allowed on cover art (normal numbers are allowed).');
  }

  // Verify forbidden company/DSP/watermark text
  const dlNorm = normalizeAsciiFold(parsed.dl);
  if (dlNorm && !dlNorm.includes('parental advisory') && !dlNorm.includes('explicit content')) {
    noCompanyLogo = false;
    forcedReasons.push(`Remove third-party company/brand logo or watermark ("${parsed.dl}") from cover art.`);
  } else {
    const txtFold = normalizeAsciiFold(parsed.txt);
    const matchedBrand = FORBIDDEN_BRAND_PATTERNS.find((b) => txtFold.includes(b));
    if (matchedBrand) {
      noCompanyLogo = false;
      forcedReasons.push('Remove any company, label, or DSP brand logo/watermark from the cover art (Parental Advisory is allowed).');
    }
  }

  const checks: import('../src/types.ts').PearCoverReviewChecks = {
    hasSongName,
    hasArtistName,
    featuredPrefixOk,
    noCompanyLogo,
    noNumbers,
    hasParentalAdvisory: Boolean(parsed.p),
  };

  const strictlyApproved =
    checks.hasSongName &&
    checks.hasArtistName &&
    checks.featuredPrefixOk &&
    checks.noCompanyLogo &&
    checks.noNumbers;

  const modelReasons = Array.isArray(parsed.r)
    ? parsed.r.map((r) => String(r).trim()).filter(Boolean)
    : [];
  const combinedReasons = Array.from(new Set([...forcedReasons, ...modelReasons])).slice(0, 6);

  if (!strictlyApproved && combinedReasons.length === 0) {
    if (!checks.hasSongName) combinedReasons.push('The song/release title must be clearly visible on the cover artwork.');
    if (!checks.hasArtistName) combinedReasons.push('The main artist name must be clearly visible and must NOT have "ft.", "feat.", or "featuring" before it.');
    if (!checks.featuredPrefixOk) combinedReasons.push('Every featured artist name must be preceded by "feat.", "ft.", or "featuring".');
    if (!checks.noCompanyLogo) combinedReasons.push('Remove any company, label, or brand logo/watermark from the cover art (Parental Advisory is allowed).');
    if (!checks.noNumbers) combinedReasons.push('Phone, mobile, or WhatsApp contact numbers are not allowed on cover art (normal numbers are allowed).');
  }

  const aiGeneratedLikelihood: import('../src/types.ts').PearAiLikelihood =
    parsed.ai === 'ai'
      ? 'likely_ai'
      : parsed.ai === 'h'
        ? 'likely_human'
        : 'uncertain';

  const confidence = Math.max(
    0,
    Math.min(100, Math.round(Number(parsed.c ?? 50) || 50)),
  );

  const aiSignals = Array.isArray(parsed.sig)
    ? parsed.sig.map((s) => String(s).trim()).filter(Boolean).slice(0, 3)
    : [];

  const verdictSummary = strictlyApproved
    ? String(parsed.s || '').trim() || 'Cover art passed all Pear compliance checks.'
    : combinedReasons[0] ||
      String(parsed.s || '').trim() ||
      'Cover art rejected by Pear — please fix the listed issues and upload again.';

  const finalReview: PearCoverReview = {
    approved: strictlyApproved,
    summary: verdictSummary,
    reasons: strictlyApproved ? [] : combinedReasons,
    checks,
    ...(parsed.dt ? { detectedTitle: parsed.dt.slice(0, 140) } : {}),
    ...(parsed.da ? { detectedArtist: parsed.da.slice(0, 140) } : {}),
    aiGeneratedLikelihood,
    aiConfidence: confidence,
    aiSignals,
    checkedAt: new Date().toISOString(),
    source: sourceLabel,
  };

  if (coverReviewCache.size >= 40) {
    const oldestKey = coverReviewCache.keys().next().value;
    if (oldestKey) coverReviewCache.delete(oldestKey);
  }
  coverReviewCache.set(cacheKey, { review: finalReview, at: Date.now() });

  return finalReview;
}

