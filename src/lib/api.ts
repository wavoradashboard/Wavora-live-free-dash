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
}

export async function uploadMediaFile(file: File): Promise<UploadedFileResponse> {
  const form = new FormData();
  form.append('file', file);
  return apiRequest<UploadedFileResponse>('/api/upload', {
    method: 'POST',
    body: form,
  });
}
