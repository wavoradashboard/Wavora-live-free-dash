import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const SCOPES = ['https://www.googleapis.com/auth/drive.file'] as const;

const DRIVE_FOLDER_NAME = 'Wavora Live Cover Thumbnails';

const firebaseApp = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
const firebaseAuth = getAuth(firebaseApp);

const googleProvider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  googleProvider.addScope(scope);
}
googleProvider.setCustomParameters({
  prompt: 'consent select_account',
});

// Keep OAuth access token strictly in memory (never localStorage or sessionStorage)
let cachedAccessToken: string | null = null;
let cachedFolderId: string | null = null;
let isSigningIn = false;

const LINKED_DRIVE_EMAIL_KEY = 'wavora_drive_linked_email_v1';

export function getLinkedDriveEmail(): string | null {
  const liveEmail = firebaseAuth.currentUser?.email;
  if (liveEmail) return liveEmail;
  try {
    return localStorage.getItem(LINKED_DRIVE_EMAIL_KEY) || null;
  } catch {
    return null;
  }
}

function setLinkedDriveEmail(email: string | null): void {
  try {
    if (email) {
      localStorage.setItem(LINKED_DRIVE_EMAIL_KEY, email);
    } else {
      localStorage.removeItem(LINKED_DRIVE_EMAIL_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function getCachedDriveToken(): string | null {
  return cachedAccessToken;
}

export function getConnectedDriveUser(): User | null {
  return firebaseAuth.currentUser;
}

export function initGoogleDriveAuth(
  onUpdate: (user: User | null, accessToken: string | null, linkedEmail: string | null) => void,
): () => void {
  return onAuthStateChanged(firebaseAuth, (user) => {
    if (!user) {
      cachedAccessToken = null;
      cachedFolderId = null;
      onUpdate(null, null, getLinkedDriveEmail());
      return;
    }
    if (user.email) {
      setLinkedDriveEmail(user.email);
    }
    const email = user.email || getLinkedDriveEmail();
    if (cachedAccessToken) {
      onUpdate(user, cachedAccessToken, email);
    } else if (!isSigningIn) {
      onUpdate(user, null, email);
    }
  });
}

export async function connectGoogleDrive(options?: {
  forceConsent?: boolean;
}): Promise<{ user: User; accessToken: string }> {
  try {
    isSigningIn = true;
    const hintedEmail = getLinkedDriveEmail();
    const shouldForceConsent = Boolean(options?.forceConsent) || !firebaseAuth.currentUser;
    googleProvider.setCustomParameters({
      prompt: shouldForceConsent ? 'consent select_account' : 'select_account',
      ...(hintedEmail ? { login_hint: hintedEmail } : {}),
    });

    const result = await signInWithPopup(firebaseAuth, googleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Google sign-in completed, but Drive permission was not granted.');
    }
    cachedAccessToken = credential.accessToken;
    cachedFolderId = null;
    if (result.user.email) {
      setLinkedDriveEmail(result.user.email);
    }
    return { user: result.user, accessToken: credential.accessToken };
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/unauthorized-domain') {
      const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
      throw new Error(
        `Domain "${host}" is not authorized in Firebase Auth. Open Firebase Console → Authentication → Settings → Authorized domains and add "${host}".`,
      );
    }
    if (code === 'auth/popup-closed-by-user') {
      throw new Error('Google sign-in popup was closed before finishing.');
    }
    if (code === 'auth/popup-blocked') {
      throw new Error('Pop-up was blocked by the browser. Allow pop-ups for this site and try again.');
    }
    throw err;
  } finally {
    isSigningIn = false;
  }
}

export async function disconnectGoogleDrive(): Promise<void> {
  cachedAccessToken = null;
  cachedFolderId = null;
  setLinkedDriveEmail(null);
  await signOut(firebaseAuth);
}

export interface ThumbnailResult {
  blob: Blob;
  dataUrl: string;
  width: number;
  height: number;
  sizeBytes: number;
}

function drawResizedToCanvas(
  source: CanvasImageSource,
  origW: number,
  origH: number,
  maxDimension: number,
  quality: number,
): Promise<ThumbnailResult> {
  let targetW = maxDimension;
  let targetH = maxDimension;
  if (origW >= origH) {
    targetW = Math.min(maxDimension, Math.max(1, origW));
    targetH = Math.max(1, Math.round((origH / Math.max(1, origW)) * targetW));
  } else {
    targetH = Math.min(maxDimension, Math.max(1, origH));
    targetW = Math.max(1, Math.round((origW / Math.max(1, origH)) * targetH));
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return Promise.reject(new Error('Could not initialize canvas for thumbnail generation.'));
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#16141d';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(source, 0, 0, targetW, targetH);

  const dataUrl = canvas.toDataURL('image/jpeg', quality);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Failed to encode JPEG thumbnail.'));
          return;
        }
        resolve({
          blob,
          dataUrl,
          width: targetW,
          height: targetH,
          sizeBytes: blob.size,
        });
      },
      'image/jpeg',
      quality,
    );
  });
}

/**
 * Generates an ultra-compact square JPEG thumbnail (default 160x160 px, ~4-8 KB).
 * Uses createImageBitmap for Blobs/Files to avoid crossOrigin quirks on large 3000x3000 covers.
 */
export async function generateSmallThumbnail(
  source: File | Blob | string,
  maxDimension = 160,
  quality = 0.62,
): Promise<ThumbnailResult> {
  // Fast, CORS-safe path for Blob/File sources
  if (typeof source !== 'string' && typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(source);
      try {
        return await drawResizedToCanvas(bitmap, bitmap.width, bitmap.height, maxDimension, quality);
      } finally {
        bitmap.close();
      }
    } catch {
      // Fall through to HTMLImageElement decoder below
    }
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    let objectUrl: string | null = null;

    if (typeof source === 'string') {
      if (!source.startsWith('data:') && !source.startsWith('blob:')) {
        img.crossOrigin = 'anonymous';
      }
      img.src = source;
    } else {
      objectUrl = URL.createObjectURL(source);
      img.src = objectUrl;
    }

    const cleanup = () => {
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
        objectUrl = null;
      }
    };

    img.onload = async () => {
      try {
        const res = await drawResizedToCanvas(
          img,
          img.naturalWidth || img.width || 160,
          img.naturalHeight || img.height || 160,
          maxDimension,
          quality,
        );
        cleanup();
        resolve(res);
      } catch (err) {
        cleanup();
        reject(err instanceof Error ? err : new Error('Failed to resize cover artwork.'));
      }
    };

    img.onerror = () => {
      cleanup();
      reject(new Error('Could not decode cover artwork image for thumbnail.'));
    };
  });
}

async function parseGoogleApiError(res: Response, fallback: string): Promise<string> {
  const raw = await res.text().catch(() => '');
  let msg = fallback;
  try {
    const parsed = JSON.parse(raw) as {
      error?: { message?: string; status?: string; errors?: { reason?: string }[] };
    };
    const apiMsg = parsed.error?.message || '';
    const reason = parsed.error?.errors?.[0]?.reason || '';
    if (reason === 'accessNotConfigured' || apiMsg.toLowerCase().includes('has not been used in project')) {
      return 'Google Drive API is disabled in your Google Cloud project. Enable Google Drive API in Cloud Console and try again.';
    }
    if (
      reason === 'insufficientPermissions' ||
      apiMsg.toLowerCase().includes('insufficient authentication scopes')
    ) {
      return 'Google Drive permission was not granted. Click Connect Google Drive and allow the Drive file checkbox.';
    }
    if (
      res.status === 429 ||
      /rate[\s_-]*(?:limit|exceeded)|too many requests|userratelimitexceeded|quota[\s_-]*exceeded/i.test(
        `${apiMsg} ${reason}`,
      )
    ) {
      return 'Google Drive rate limit reached. Please wait a minute and try syncing again.';
    }
    if (apiMsg) msg = apiMsg;
  } catch {
    if (res.status === 429 || /rate[\s_-]*(?:limit|exceeded)/i.test(raw)) {
      return 'Google Drive rate limit reached. Please wait a minute and try syncing again.';
    }
    if (raw.trim()) msg = raw.trim().slice(0, 180);
  }
  return msg;
}

async function getOrCreateThumbnailsFolder(accessToken: string): Promise<string | null> {
  if (cachedFolderId) return cachedFolderId;

  const q = encodeURIComponent(
    `name = '${DRIVE_FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
  );
  const searchRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&pageSize=1`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );

  if (searchRes.status === 401) {
    cachedAccessToken = null;
    throw new Error('Google Drive session expired. Please reconnect Google Drive.');
  }

  if (!searchRes.ok) {
    const errMsg = await parseGoogleApiError(searchRes, 'Unable to access Google Drive folder.');
    throw new Error(errMsg);
  }

  const data = (await searchRes.json()) as { files?: { id: string }[] };
  if (data.files && data.files[0]?.id) {
    cachedFolderId = data.files[0].id;
    return cachedFolderId;
  }

  const createRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: DRIVE_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });

  if (createRes.status === 401) {
    cachedAccessToken = null;
    throw new Error('Google Drive session expired. Please reconnect Google Drive.');
  }

  if (!createRes.ok) {
    return null;
  }

  const folder = (await createRes.json()) as { id?: string };
  if (folder.id) {
    cachedFolderId = folder.id;
    return folder.id;
  }
  return null;
}

export interface DriveUploadResult {
  fileId: string;
  name: string;
  webViewLink?: string;
  thumbnailLink: string;
  directEmbedUrl: string;
}

/**
 * Uploads the tiny JPEG thumbnail into "Wavora Live Cover Thumbnails" in Google Drive,
 * grants anyone-with-link read access so both artists and admins can render it cleanly,
 * and returns the direct CDN URL.
 */
export async function uploadThumbnailToGoogleDrive(
  blob: Blob,
  releaseTitle: string,
  accessToken: string,
): Promise<DriveUploadResult> {
  let folderId: string | null = null;
  try {
    folderId = await getOrCreateThumbnailsFolder(accessToken);
  } catch (err) {
    // Propagate critical auth/API-disabled/permission errors immediately
    const msg = err instanceof Error ? err.message : '';
    if (
      msg.includes('expired') ||
      msg.includes('disabled') ||
      msg.includes('permission was not granted')
    ) {
      throw err;
    }
    console.warn('Could not locate/create Drive folder, uploading to Drive root:', err);
  }

  const safeTitle = (releaseTitle || 'release')
    .replace(/[^a-zA-Z0-9_\- ]/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, 60);
  const fileName = `wavora_thumb_${safeTitle || 'cover'}_${Date.now()}.jpg`;

  const metadata: Record<string, unknown> = {
    name: fileName,
    mimeType: 'image/jpeg',
    description: `Wavora Live tiny cover art thumbnail for "${releaseTitle}". Keeps artwork visible even if high-res files are deleted from Cloudflare.`,
    appProperties: {
      app: 'WavoraLive',
      purpose: 'coverArtThumbnail',
    },
  };
  if (folderId) {
    metadata.parents = [folderId];
  }

  const boundary = `-------wavora_drive_${Math.random().toString(36).slice(2)}`;
  const encoder = new TextEncoder();
  const metaPart = encoder.encode(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n`,
  );
  const mediaHeader = encoder.encode(`--${boundary}\r\nContent-Type: image/jpeg\r\n\r\n`);
  const mediaBytes = new Uint8Array(await blob.arrayBuffer());
  const footer = encoder.encode(`\r\n--${boundary}--`);

  const body = new Uint8Array(
    metaPart.byteLength + mediaHeader.byteLength + mediaBytes.byteLength + footer.byteLength,
  );
  let offset = 0;
  body.set(metaPart, offset);
  offset += metaPart.byteLength;
  body.set(mediaHeader, offset);
  offset += mediaHeader.byteLength;
  body.set(mediaBytes, offset);
  offset += mediaBytes.byteLength;
  body.set(footer, offset);

  const uploadRes = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink,thumbnailLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    },
  );

  if (uploadRes.status === 401) {
    cachedAccessToken = null;
    throw new Error('Google Drive session expired. Please reconnect Google Drive.');
  }

  if (!uploadRes.ok) {
    const errMsg = await parseGoogleApiError(
      uploadRes,
      'Failed to upload cover thumbnail to Google Drive.',
    );
    throw new Error(errMsg);
  }

  const fileData = (await uploadRes.json()) as {
    id: string;
    name: string;
    webViewLink?: string;
    thumbnailLink?: string;
  };

  // Allow read-only link viewing so both artists and admins see the thumbnail in <img>
  try {
    await fetch(`https://www.googleapis.com/drive/v3/files/${fileData.id}/permissions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ role: 'reader', type: 'anyone' }),
    });
  } catch {
    // Non-fatal; Google Drive upload still succeeded
  }

  const directEmbedUrl = `https://lh3.googleusercontent.com/d/${fileData.id}=w240`;

  return {
    fileId: fileData.id,
    name: fileData.name,
    webViewLink: fileData.webViewLink,
    thumbnailLink: fileData.thumbnailLink || directEmbedUrl,
    directEmbedUrl,
  };
}
