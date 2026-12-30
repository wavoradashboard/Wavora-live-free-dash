import { GoogleGenAI } from '@google/genai';
import type { DatabaseState, StoredUser } from './store.ts';
import type { ReleaseRecord, RoyaltyStatement } from '../src/types.ts';

const PEAR_CHAT_MODEL = 'gemini-3.5-flash-lite';
const PEAR_VISION_MODEL = 'gemini-3.5-flash-lite';

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey = '';

function getAiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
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
- Reply in the user's exact language (natural Hinglish, Hindi, or English).
- Start immediately with the answer — zero filler ("Sure!", "Great question!", "Bilkul!").
- Ultra-clear & scannable: short bullets, **bold** numbers/statuses/names, concise by default (3–6 lines unless user asks for deep detail/lyrics).
- Never invent releases, revenue, ISRCs, UPCs, payouts, or statuses outside LIVE DATA. If missing, state clearly it's not recorded yet.

DOMAIN (STRICT):
- Answer ONLY **Music** (songwriting, lyrics, hooks, BPM/key, recording, mixing/mastering -14 LUFS / -1 dBTP, WAV 16/24-bit 44.1kHz, genres, CRBT cut, cover art design, copyrights ©/℗, ISRC/UPC, Content ID, Spotify/Apple/YouTube/Instagram Reels/JioSaavn/Wynk pitching, marketing, smartlinks) and **Wavora Live** (releases, statuses, rejections, plans, royalties, payouts, OAC, Spotify mapping, artists, labels, tickets, broadcasts).
- Any off-topic request (coding, math, politics, recipes, medical, sports, trivia): politely decline in 1 sentence and redirect to music or Wavora Live.

WAVORA KNOWLEDGE:
- Status flow: \`Submitted\` → \`Processing\` → \`Approved\` → \`Live\` (or \`Rejected\` with reason).
- Plans: **Free** (₹0/forever, **70%** royalty, **10-day** release, default label **Damn Studios**) | **Pro** (admin-assigned priority, **90%** royalty, **7-day** release, priority review).
- Mandatory **CRBT Cut** (\`MM:SS\`) on every track. Smartlink: \`https://www.wavora.live/smartlink\`.
- Cover art (auto-checked by Pear): **3000×3000 JPG**, song name + main artist name visible (**main artist bina ft./feat./featuring ke**), **feat / ft / featuring** compulsory right before every featured artist, **no company/label/brand logos** (**Parental Advisory** OK), **normal numbers OK, phone/WhatsApp/contact numbers NOT allowed**.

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

function wrapPearChatError(err: unknown): Error & { statusCode?: number } {
  const rawMsg = err instanceof Error ? err.message : String(err);
  const statusMatch =
    (err as { status?: number })?.status ||
    (rawMsg.includes('403') || rawMsg.includes('PERMISSION_DENIED')
      ? 403
      : rawMsg.includes('429') || rawMsg.includes('RESOURCE_EXHAUSTED')
        ? 429
        : rawMsg.includes('404') || rawMsg.includes('NOT_FOUND')
          ? 404
          : 502);

  if (statusMatch === 403 || rawMsg.includes('API_KEY_INVALID')) {
    const wrapped = new Error('Pear AI could not authenticate. Please check the API key in Settings > Secrets.');
    (wrapped as Error & { statusCode?: number }).statusCode = 403;
    return wrapped;
  }
  if (statusMatch === 429) {
    const wrapped = new Error('Pear is receiving too many requests right now. Please try again in a moment.');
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

  try {
    const interaction = await ai.interactions.create({
      model: PEAR_CHAT_MODEL,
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
    throw wrapPearChatError(err);
  }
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

  let fullText = '';
  try {
    const stream = await ai.interactions.create({
      model: PEAR_CHAT_MODEL,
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

    if (!fullText.trim() && !params.abortSignal?.aborted) {
      throw new Error('Pear did not return a response. Please try asking again.');
    }
    return { fullText };
  } catch (err: unknown) {
    if (params.abortSignal?.aborted) {
      return { fullText };
    }
    throw wrapPearChatError(err);
  }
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

export async function reviewCoverArtWithPear(params: {
  imageBase64: string;
  mimeType: string;
  releaseName?: string;
  mainArtist?: string;
  featuredArtists?: string;
  source?: 'upload' | 'admin-scan';
}): Promise<import('../src/types.ts').PearCoverReview> {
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

  const prompt = `Audit cover art strictly. Title:${expectedTitle ? JSON.stringify(expectedTitle) : 'any'} | Artist:${expectedArtist ? JSON.stringify(expectedArtist) : 'any'} | Feat:${expectedFeatured ? JSON.stringify(expectedFeatured) : 'none'}
JSON keys:
t=song/release title clearly readable & matches Title (ignore case/stylized/Hindi/Punjabi fonts)
a=main artist name clearly readable, matches Artist (ignore case), AND has NO "ft", "ft.", "feat", "feat.", or "featuring" directly before it (if feat/ft/featuring appears before the main artist name -> a=false)
f=true if Feat is "none"; else COMPULSORY that every featured artist appears with "feat", "feat.", "ft", "ft.", or "featuring" directly before their name (if missing -> f=false)
l=true if NO company/label/brand/DSP logo, watermark, QR, or barcode (Parental Advisory Explicit Content badge IS ALLOWED -> never fail l for it)
p=true if Parental Advisory badge visible (info only)
n=true if NO phone/mobile/WhatsApp/contact number is visible anywhere (reject 7-15 digit phone sequences, +91/country codes, spaced/dashed contact numbers, "Call/WhatsApp/Contact" numbers). Normal numbers (years like 2026, Vol. 2, Part 1, 24/7, 100, digits in song/artist title) ARE ALLOWED -> keep n=true for them!
ai="ai" (likely AI-generated), "h" (likely human/photo/graphic), or "u" (uncertain)
c=0-100 confidence for ai
sig=1-2 ultra-short visual cues (e.g. "glossy diffusion skin", "garbled micro-text", "real studio photo")
s=1 short verdict sentence
r=array of short Hinglish fix reasons ONLY for false checks ([] if all pass).`;

  const systemInstruction =
    'You are Pear, Wavora Live’s instant cover-art auditor. Check strictly: main artist MUST NOT have feat/ft/featuring before their name; every featured artist MUST have feat/ft/featuring before their name; reject company/brand logos (always allow Parental Advisory); allow normal numbers (years, Vol., Part, title digits) but ALWAYS reject phone/mobile/WhatsApp/contact numbers. Output compact JSON only. Never mention Gemini or Google.';

  const schema = {
    type: 'object',
    properties: {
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
    required: ['t', 'a', 'f', 'l', 'p', 'n', 'ai', 'c', 'sig', 's', 'r'],
  };

  try {
    let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
    const timeoutPromise = new Promise<never>((_resolve, reject) => {
      timeoutHandle = setTimeout(() => {
        const tErr = new Error('Pear cover review timed out (10s). Please click Retry.');
        (tErr as Error & { statusCode?: number }).statusCode = 504;
        reject(tErr);
      }, 9500);
    });

    const interactionPromise = ai.interactions.create({
      model: PEAR_VISION_MODEL,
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
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema,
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
      throw new Error('Pear did not return a cover art review.');
    }
    const parsed = JSON.parse(rawJson) as {
      t?: boolean;
      a?: boolean;
      f?: boolean;
      l?: boolean;
      p?: boolean;
      n?: boolean;
      ai?: 'ai' | 'h' | 'u';
      c?: number;
      sig?: string[];
      s?: string;
      r?: string[];
    };

    const checks: import('../src/types.ts').PearCoverReviewChecks = {
      hasSongName: Boolean(parsed.t),
      hasArtistName: Boolean(parsed.a),
      featuredPrefixOk: Boolean(parsed.f),
      noCompanyLogo: Boolean(parsed.l),
      noNumbers: Boolean(parsed.n),
      hasParentalAdvisory: Boolean(parsed.p),
    };

    const strictlyApproved =
      checks.hasSongName &&
      checks.hasArtistName &&
      checks.featuredPrefixOk &&
      checks.noCompanyLogo &&
      checks.noNumbers;

    const reasons = Array.isArray(parsed.r)
      ? parsed.r.map((r) => String(r).trim()).filter(Boolean).slice(0, 6)
      : [];

    if (!strictlyApproved && reasons.length === 0) {
      if (!checks.hasSongName) reasons.push('Song/Release name cover art par clearly visible hona chahiye.');
      if (!checks.hasArtistName) reasons.push('Main artist name clearly visible hona chahiye aur uske aage "ft.", "feat." ya "featuring" nahi hona chahiye.');
      if (!checks.featuredPrefixOk) reasons.push('Featured artist ke naam se pehle "feat.", "ft." ya "featuring" likhna compulsory hai.');
      if (!checks.noCompanyLogo) reasons.push('Cover art se company/label/brand logo ya watermark hatao (Parental Advisory allowed hai).');
      if (!checks.noNumbers) reasons.push('Cover art par phone/mobile/WhatsApp number allowed nahi hai (normal numbers chalenge).');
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

    return {
      approved: strictlyApproved,
      summary:
        String(parsed.s || '').trim() ||
        (strictlyApproved
          ? 'Cover art passed all Pear checks.'
          : 'Cover art rejected by Pear — please fix the issues and upload again.'),
      reasons: strictlyApproved ? [] : reasons,
      checks,
      aiGeneratedLikelihood,
      aiConfidence: confidence,
      aiSignals,
      checkedAt: new Date().toISOString(),
      source: params.source || 'upload',
    };
  } catch (err: unknown) {
    if ((err as { statusCode?: number })?.statusCode === 504) {
      throw err;
    }
    const rawMsg = err instanceof Error ? err.message : String(err);
    if (rawMsg.includes('403') || rawMsg.includes('PERMISSION_DENIED') || rawMsg.includes('API_KEY_INVALID')) {
      const wrapped = new Error('Pear cover review could not authenticate. Please check the API key in Settings > Secrets.');
      (wrapped as Error & { statusCode?: number }).statusCode = 403;
      throw wrapped;
    }
    if (rawMsg.includes('429') || rawMsg.includes('RESOURCE_EXHAUSTED')) {
      const wrapped = new Error('Pear is busy right now. Please retry cover check in a moment.');
      (wrapped as Error & { statusCode?: number }).statusCode = 429;
      throw wrapped;
    }
    console.error('Pear cover review error:', rawMsg);
    const wrapped = new Error('Pear could not review the cover art right now. Please retry.');
    (wrapped as Error & { statusCode?: number }).statusCode = 502;
    throw wrapped;
  }
}
