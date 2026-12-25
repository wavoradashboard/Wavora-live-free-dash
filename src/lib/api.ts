import type { UserProfile } from '../types';

const TOKEN_KEY = 'yume_session_token_v1';
const CACHED_USER_KEY = 'wavora_cached_user_v1';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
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

  const response = await fetch(path, {
    credentials: 'include',
    ...options,
    headers,
  });

  const text = await response.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!response.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed (${response.status}).`;
    throw new ApiError(message, response.status);
  }

  return data as T;
}

export interface UploadedFileResponse {
  id: string;
  url: string;
  downloadUrl: string;
  name: string;
  size: number;
  mimeType: string;
  provider?: 'r2' | 'local';
}

interface PresignResponse {
  useDirectUpload: boolean;
  id?: string;
  storageKey?: string;
  uploadUrl?: string;
  publicUrl?: string;
  downloadUrl?: string;
  contentType?: string;
}

function uploadWithXhr(
  url: string,
  options: {
    method: 'POST' | 'PUT';
    body: FormData | File;
    headers?: Record<string, string>;
    withCredentials?: boolean;
    onProgress?: (percent: number) => void;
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
          const pct = Math.min(99, Math.max(0, Math.round((ev.loaded / ev.total) * 100)));
          options.onProgress?.(pct);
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
    xhr.timeout = 10 * 60 * 1000; // 10 minutes for large WAV masters
    xhr.send(options.body);
  });
}

export async function uploadMediaFile(
  file: File,
  options?: { onProgress?: (percent: number) => void },
): Promise<UploadedFileResponse> {
  const onProgress = options?.onProgress;
  onProgress?.(0);

  // 1) Try Direct-to-Cloudflare-R2 presigned PUT (bypasses 4.5 MB serverless limit for large WAVs)
  let directErrorMessage = '';
  try {
    const presign = await apiRequest<PresignResponse>('/api/upload/presign', {
      method: 'POST',
      body: JSON.stringify({
        name: file.name,
        size: file.size,
        mimeType: file.type || 'application/octet-stream',
      }),
    });

    if (
      presign.useDirectUpload &&
      presign.uploadUrl &&
      presign.id &&
      presign.storageKey &&
      presign.contentType
    ) {
      const putRes = await uploadWithXhr(presign.uploadUrl, {
        method: 'PUT',
        body: file,
        headers: {
          'Content-Type': presign.contentType,
        },
        withCredentials: false,
        onProgress,
      });

      if (putRes.status >= 200 && putRes.status < 300) {
        const completed = await apiRequest<UploadedFileResponse>('/api/upload/complete', {
          method: 'POST',
          body: JSON.stringify({
            id: presign.id,
            storageKey: presign.storageKey,
            name: file.name,
            size: file.size,
            mimeType: presign.contentType,
          }),
        });
        onProgress?.(100);
        return completed;
      }
      directErrorMessage = `R2 rejected upload (HTTP ${putRes.status}).`;
      throw new Error(directErrorMessage);
    }
  } catch (directErr) {
    directErrorMessage = directErr instanceof Error ? directErr.message : 'Direct R2 upload failed.';
    console.warn('Direct R2 upload unavailable, falling back to /api/upload:', directErrorMessage);
  }

  // 2) Fallback: Multipart upload through /api/upload with live XHR progress
  const form = new FormData();
  form.append('file', file);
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
    onProgress,
  });

  let parsed: unknown = null;
  try {
    parsed = res.text ? JSON.parse(res.text) : null;
  } catch {
    parsed = null;
  }

  if (res.status < 200 || res.status >= 300) {
    if (res.status === 413) {
      throw new ApiError(
        directErrorMessage
          ? `Server upload limit hit (413) and direct R2 upload failed (${directErrorMessage}). Check Cloudflare R2 CORS policy or paste a Google Drive link.`
          : 'File is too large for server upload. Enable CORS on your Cloudflare R2 bucket for direct WAV upload, or paste a Google Drive link.',
        413,
      );
    }
    const msg =
      parsed && typeof parsed === 'object' && 'error' in parsed && typeof (parsed as { error: unknown }).error === 'string'
        ? (parsed as { error: string }).error
        : `Upload failed (${res.status}).`;
    throw new ApiError(msg, res.status);
  }

  onProgress?.(100);
  return parsed as UploadedFileResponse;
}

