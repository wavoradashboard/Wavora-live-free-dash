import type { DashboardSnapshot, UserProfile } from '../types';

const TOKEN_KEY = 'yume_session_token_v1';
const CACHED_USER_KEY = 'wavora_cached_user_v1';
const CACHED_SNAPSHOT_PREFIX = 'wavora_cached_snapshot_v1:';

export class ApiError extends Error {
  status: number;
  data?: unknown;
  constructor(message: string, status: number, data?: unknown) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

function normalizeHttpErrorMessage(rawMessage: string | null, status: number, rawBody: string): string {
  const candidate = (rawMessage || '').trim();
  const isRawRateLimit =
    status === 429 ||
    /^rate[\s_-]*(?:limit|exceeded)\.?$/i.test(candidate) ||
    /^rate[\s_-]*(?:limit|exceeded)\.?$/i.test(rawBody.trim());
  if (isRawRateLimit && (!candidate || /^rate[\s_-]*(?:limit|exceeded)\.?$/i.test(candidate))) {
    return 'Too many requests right now — please wait a few seconds and try again.';
  }
  return candidate || `Request failed (${status}).`;
}

export function getStoredToken(): string | null {
  try {
    const local = localStorage.getItem(TOKEN_KEY);
    if (local) return local;
  } catch {
    // ignore storage access errors
  }
  try {
    const sess = sessionStorage.getItem(TOKEN_KEY);
    if (sess) {
      try {
        localStorage.setItem(TOKEN_KEY, sess);
      } catch {
        // ignore
      }
      return sess;
    }
  } catch {
    // ignore
  }
  return null;
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // ignore storage quota errors
  }
  try {
    if (token) {
      sessionStorage.setItem(TOKEN_KEY, token);
    } else {
      sessionStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // ignore storage quota errors
  }
  if (!token) {
    setCachedUser(null);
  }
}

export function getCachedUser(): UserProfile | null {
  try {
    const raw = localStorage.getItem(CACHED_USER_KEY) || sessionStorage.getItem(CACHED_USER_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UserProfile;
    return parsed && typeof parsed.id === 'string' ? parsed : null;
  } catch {
    return null;
  }
}

export function setCachedUser(user: UserProfile | null): void {
  const payload = user ? JSON.stringify(user) : null;
  try {
    if (payload) {
      localStorage.setItem(CACHED_USER_KEY, payload);
    } else {
      localStorage.removeItem(CACHED_USER_KEY);
    }
  } catch {
    // ignore
  }
  try {
    if (payload) {
      sessionStorage.setItem(CACHED_USER_KEY, payload);
    } else {
      sessionStorage.removeItem(CACHED_USER_KEY);
    }
  } catch {
    // ignore
  }
}

export function getCachedSnapshot(scopeKey: string): DashboardSnapshot | null {
  if (!scopeKey) return null;
  try {
    const raw = localStorage.getItem(`${CACHED_SNAPSHOT_PREFIX}${scopeKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DashboardSnapshot;
    if (!parsed || !Array.isArray(parsed.users) || !Array.isArray(parsed.releases)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function setCachedSnapshot(scopeKey: string, snapshot: DashboardSnapshot): void {
  if (!scopeKey) return;
  try {
    localStorage.setItem(`${CACHED_SNAPSHOT_PREFIX}${scopeKey}`, JSON.stringify(snapshot));
  } catch {
    // ignore storage quota errors
  }
}

export function clearCachedSnapshots(): void {
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(CACHED_SNAPSHOT_PREFIX)) {
        toRemove.push(k);
      }
    }
    for (const k of toRemove) {
      localStorage.removeItem(k);
    }
  } catch {
    // ignore
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(options.headers || {});
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (options.body && !(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const method = (options.method || 'GET').toUpperCase();
  const maxAttempts = method === 'GET' ? 2 : 1;
  const retryDelays = [250];
  const REQUEST_TIMEOUT_MS = 12000;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    let response: Response;
    const controller = !options.signal ? new AbortController() : null;
    const timer = controller
      ? window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
      : null;

    try {
      response = await fetch(path, {
        credentials: 'include',
        cache: 'no-store',
        ...options,
        signal: options.signal ?? controller?.signal,
        headers,
      });
    } catch (networkErr) {
      if (timer !== null) window.clearTimeout(timer);
      const isAbort =
        networkErr instanceof DOMException && networkErr.name === 'AbortError';
      if (!isAbort && attempt < maxAttempts - 1) {
        await new Promise((r) => window.setTimeout(r, retryDelays[attempt] ?? 300));
        continue;
      }
      throw isAbort
        ? new ApiError('Server took too long to respond. Please retry.', 504)
        : networkErr;
    }
    if (timer !== null) window.clearTimeout(timer);

    if (
      method === 'GET' &&
      (response.status === 429 || response.status === 502 || response.status === 503 || response.status === 504) &&
      attempt < maxAttempts - 1
    ) {
      const waitMs =
        response.status === 429
          ? 1200 + Math.floor(Math.random() * 400)
          : retryDelays[attempt] ?? 300;
      await new Promise((r) => window.setTimeout(r, waitMs));
      continue;
    }

    const text = await response.text();
    let data: unknown = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }

    if (!response.ok) {
      const rawError =
        data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
          ? (data as { error: string }).error
          : null;
      const message = normalizeHttpErrorMessage(rawError, response.status, text);
      throw new ApiError(message, response.status, data);
    }

    return data as T;
  }

  throw new ApiError('Unable to reach server. Please retry.', 503);
}

export interface UploadedFileResponse {
  id: string;
  url: string;
  downloadUrl: string;
  name: string;
  size: number;
  mimeType: string;
  provider?: 'r2' | 'supabase' | 'local';
}

interface PresignResponse {
  useDirectUpload: boolean;
  provider?: 'r2' | 'supabase';
  reason?: string;
  id?: string;
  storageKey?: string;
  uploadUrl?: string;
  uploadToken?: string;
  publicUrl?: string;
  downloadUrl?: string;
  contentType?: string;
}

const MULTIPART_CHUNK_BYTES = 5 * 1024 * 1024; // 5 MiB exact minimum required by Cloudflare R2 / S3 multipart spec (fits well under Cloud Run 32 MB limit)
const SUPABASE_BACKUP_MAX_BYTES = 50 * 1024 * 1024; // Supabase Storage Free tier single-file limit (50 MB)

interface MultipartStartResponse {
  id: string;
  storageKey: string;
  uploadId: string;
  uploadToken: string;
  contentType: string;
}

function uploadWithXhr(
  url: string,
  options: {
    method: 'POST' | 'PUT';
    body: FormData | File | Blob;
    headers?: Record<string, string>;
    withCredentials?: boolean;
    onProgress?: (loadedBytes: number, totalBytes: number) => void;
  },
): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(options.method, url, true);
    if (options.withCredentials) {
      xhr.withCredentials = true;
    }
    if (options.headers) {
      for (const [k, v] of Object.entries(options.headers)) {
        xhr.setRequestHeader(k, v);
      }
    }
    if (options.onProgress) {
      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && ev.total > 0) {
          options.onProgress?.(ev.loaded, ev.total);
        }
      };
    }
    xhr.onload = () => {
      resolve({ status: xhr.status, text: xhr.responseText || '' });
    };
    xhr.onerror = () => {
      reject(new Error('Network or CORS error while uploading file.'));
    };
    xhr.ontimeout = () => {
      reject(new Error('Upload timed out. Check your internet connection and retry.'));
    };
    xhr.timeout = 10 * 60 * 1000;
    xhr.send(options.body);
  });
}

async function uploadViaServerMultipart(
  file: File,
  artistName: string | undefined,
  songTitle: string | undefined,
  onProgress?: (percent: number) => void,
): Promise<UploadedFileResponse> {
  const start = await apiRequest<MultipartStartResponse>('/api/upload/multipart/start', {
    method: 'POST',
    body: JSON.stringify({
      name: file.name,
      size: file.size,
      mimeType: file.type || 'application/octet-stream',
      artistName,
      songTitle,
    }),
  });

  const token = getStoredToken();
  const parts: Array<{ partNumber: number; eTag: string }> = [];
  const totalBytes = Math.max(1, file.size);
  const totalParts = Math.ceil(file.size / MULTIPART_CHUNK_BYTES);

  try {
    for (let i = 0; i < totalParts; i++) {
      const partNumber = i + 1;
      const byteStart = i * MULTIPART_CHUNK_BYTES;
      const byteEnd = Math.min(file.size, byteStart + MULTIPART_CHUNK_BYTES);
      const chunk = file.slice(byteStart, byteEnd);

      const headers: Record<string, string> = {
        'Content-Type': 'application/octet-stream',
        'x-file-id': start.id,
        'x-storage-key': start.storageKey,
        'x-upload-id': start.uploadId,
        'x-upload-token': start.uploadToken,
        'x-file-mime': start.contentType,
        'x-part-number': String(partNumber),
      };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }

      // Retry each chunk up to 2 times on transient glitches
      let partRes: { status: number; text: string } | null = null;
      let lastErr: unknown = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const res = await uploadWithXhr('/api/upload/multipart/part', {
            method: 'POST',
            body: chunk,
            headers,
            withCredentials: true,
            onProgress: (loaded) => {
              const overall = Math.min(
                99,
                Math.max(0, Math.round(((byteStart + loaded) / totalBytes) * 100)),
              );
              onProgress?.(overall);
            },
          });
          if (res.status >= 200 && res.status < 300) {
            partRes = res;
            break;
          }
          lastErr = new Error(`Chunk ${partNumber} failed (${res.status}).`);
        } catch (err) {
          lastErr = err;
        }
      }

      if (!partRes) {
        throw lastErr instanceof Error ? lastErr : new Error(`Chunk ${partNumber} upload failed.`);
      }

      const parsedPart = JSON.parse(partRes.text) as { partNumber: number; eTag: string };
      parts.push({ partNumber: parsedPart.partNumber, eTag: parsedPart.eTag });
      onProgress?.(Math.min(99, Math.round((byteEnd / totalBytes) * 100)));
    }

    const completed = await apiRequest<UploadedFileResponse>('/api/upload/multipart/complete', {
      method: 'POST',
      body: JSON.stringify({
        id: start.id,
        storageKey: start.storageKey,
        uploadId: start.uploadId,
        uploadToken: start.uploadToken,
        name: file.name,
        size: file.size,
        mimeType: start.contentType,
        parts,
      }),
    });
    onProgress?.(100);
    return completed;
  } catch (err) {
    // Best-effort abort so no incomplete multipart fragments stay in R2
    void apiRequest('/api/upload/multipart/abort', {
      method: 'POST',
      body: JSON.stringify({
        id: start.id,
        storageKey: start.storageKey,
        uploadId: start.uploadId,
        uploadToken: start.uploadToken,
        mimeType: start.contentType,
      }),
    }).catch(() => {});
    throw err;
  }
}

async function putViaPresigned(
  file: File,
  presign: PresignResponse,
  provider: 'r2' | 'supabase',
  onProgress?: (percent: number) => void,
): Promise<UploadedFileResponse> {
  if (
    !presign.uploadUrl ||
    !presign.uploadToken ||
    !presign.id ||
    !presign.storageKey ||
    !presign.contentType
  ) {
    throw new Error(`Incomplete ${provider.toUpperCase()} upload signature.`);
  }

  const headers: Record<string, string> = {
    'Content-Type': presign.contentType,
  };
  if (provider === 'supabase') {
    headers['x-upsert'] = 'false';
  }

  const putRes = await uploadWithXhr(presign.uploadUrl, {
    method: 'PUT',
    body: file,
    headers,
    withCredentials: false,
    onProgress: (loaded, total) => {
      onProgress?.(Math.min(99, Math.max(0, Math.round((loaded / total) * 100))));
    },
  });

  if (putRes.status < 200 || putRes.status >= 300) {
    throw new Error(`${provider === 'supabase' ? 'Supabase Storage' : 'R2'} rejected direct upload (HTTP ${putRes.status}).`);
  }

  const completed = await apiRequest<UploadedFileResponse>('/api/upload/complete', {
    method: 'POST',
    body: JSON.stringify({
      id: presign.id,
      storageKey: presign.storageKey,
      uploadToken: presign.uploadToken,
      provider,
      name: file.name,
      size: file.size,
      mimeType: presign.contentType,
    }),
  });
  onProgress?.(100);
  return completed;
}

export async function uploadMediaFile(
  file: File,
  options?: { onProgress?: (percent: number) => void; artistName?: string; songTitle?: string },
): Promise<UploadedFileResponse> {
  const onProgress = options?.onProgress;
  const artistName = options?.artistName?.trim() || undefined;
  const songTitle = options?.songTitle?.trim() || undefined;
  onProgress?.(0);

  // 1) Try Direct-to-Cloudflare-R2 presigned PUT first (server auto-falls back to Supabase signed URL if R2 isn't configured)
  let directErrorMessage = '';
  let triedSupabase = false;
  try {
    const presign = await apiRequest<PresignResponse>('/api/upload/presign', {
      method: 'POST',
      body: JSON.stringify({
        name: file.name,
        size: file.size,
        mimeType: file.type || 'application/octet-stream',
        artistName,
        songTitle,
        preferredProvider: 'r2',
      }),
    });

    if (presign.useDirectUpload) {
      const activeProvider: 'r2' | 'supabase' = presign.provider === 'supabase' ? 'supabase' : 'r2';
      if (activeProvider === 'supabase') {
        triedSupabase = true;
      }
      return await putViaPresigned(file, presign, activeProvider, onProgress);
    }
    if (presign.reason) {
      directErrorMessage = presign.reason;
    }
  } catch (directErr) {
    directErrorMessage = directErr instanceof Error ? directErr.message : 'Direct cloud upload failed.';
    console.warn('Direct cloud upload unavailable, trying fallback:', directErrorMessage);
  }

  // 2) Fallback for larger files (> 5 MiB): 5 MiB chunked multipart upload through our backend straight into R2
  let multipartErrorMessage = '';
  if (file.size > MULTIPART_CHUNK_BYTES) {
    try {
      return await uploadViaServerMultipart(file, artistName, songTitle, onProgress);
    } catch (multipartErr) {
      multipartErrorMessage =
        multipartErr instanceof Error ? multipartErr.message : 'Chunked R2 upload failed.';
      console.warn('Server R2 multipart upload unavailable, trying Supabase backup:', multipartErrorMessage);
    }
  }

  // 3) Automatic Backup: Direct upload to Supabase Storage (wavora-free) when R2 fails (up to 50 MB Free limit)
  let supabaseErrorMessage = '';
  if (!triedSupabase && file.size <= SUPABASE_BACKUP_MAX_BYTES) {
    triedSupabase = true;
    try {
      const supabasePresign = await apiRequest<PresignResponse>('/api/upload/presign', {
        method: 'POST',
        body: JSON.stringify({
          name: file.name,
          size: file.size,
          mimeType: file.type || 'application/octet-stream',
          artistName,
          songTitle,
          preferredProvider: 'supabase',
        }),
      });

      if (supabasePresign.useDirectUpload && supabasePresign.provider === 'supabase') {
        return await putViaPresigned(file, supabasePresign, 'supabase', onProgress);
      }
      supabaseErrorMessage = supabasePresign.reason || 'Supabase Storage backup unavailable.';
    } catch (sbErr) {
      supabaseErrorMessage = sbErr instanceof Error ? sbErr.message : 'Supabase Storage upload failed.';
      console.warn('Supabase direct backup unavailable, trying /api/upload:', supabaseErrorMessage);
    }
  }

  // 4) Final Fallback: Single multipart upload through /api/upload (server tries R2 -> Supabase -> local disk)
  const form = new FormData();
  form.append('file', file);
  if (artistName) {
    form.append('artistName', artistName);
  }
  if (songTitle) {
    form.append('songTitle', songTitle);
  }
  const token = getStoredToken();
  const headers: Record<string, string> = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await uploadWithXhr('/api/upload', {
    method: 'POST',
    body: form,
    headers,
    withCredentials: true,
    onProgress: (loaded, total) => {
      onProgress?.(Math.min(99, Math.max(0, Math.round((loaded / total) * 100))));
    },
  });

  let parsed: unknown = null;
  try {
    parsed = res.text ? JSON.parse(res.text) : null;
  } catch {
    parsed = null;
  }

  if (res.status < 200 || res.status >= 300) {
    if (res.status === 413) {
      const detail = [directErrorMessage, multipartErrorMessage, supabaseErrorMessage]
        .filter(Boolean)
        .join(' · ');
      const sizeHint =
        file.size > SUPABASE_BACKUP_MAX_BYTES
          ? ' File exceeds the 50 MB Supabase Storage backup limit.'
          : '';
      throw new ApiError(
        detail
          ? `Upload hit server limit (413) (${detail}).${sizeHint} Retry, enable R2 CORS, or paste a Google Drive link.`
          : `File is too large for single-request upload.${sizeHint} Please try again or paste a Google Drive link.`,
        413,
      );
    }
    const rawMsg =
      parsed && typeof parsed === 'object' && 'error' in parsed && typeof (parsed as { error: unknown }).error === 'string'
        ? (parsed as { error: string }).error
        : null;
    const msg = normalizeHttpErrorMessage(rawMsg, res.status, res.text || '');
    throw new ApiError(msg, res.status);
  }

  onProgress?.(100);
  return parsed as UploadedFileResponse;
}
