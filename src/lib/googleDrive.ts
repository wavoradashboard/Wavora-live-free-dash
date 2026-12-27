import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  signOut,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

// Initialize Firebase App once
export const firebaseApp = getApps().length === 0 ? initializeApp(firebaseConfig) : getApp();
export const firebaseAuth = getAuth(firebaseApp);

export const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';

const googleProvider = new GoogleAuthProvider();
googleProvider.addScope(DRIVE_FILE_SCOPE);
// Request offline/drive access
googleProvider.setCustomParameters({
  prompt: 'select_account',
});

// In-memory token cache (never stored in localStorage as per security rules)
let cachedAccessToken: string | null = null;
let isSigningIn = false;

export function getCachedDriveToken(): string | null {
  return cachedAccessToken;
}

export function setCachedDriveToken(token: string | null): void {
  cachedAccessToken = token;
}

/**
 * Initializes the Firebase auth state listener.
 */
export function initGoogleAuth(
  onSuccess?: (user: User, token: string | null) => void,
  onFailure?: () => void,
) {
  return onAuthStateChanged(firebaseAuth, async (user: User | null) => {
    if (user) {
      if (onSuccess) onSuccess(user, cachedAccessToken);
    } else {
      cachedAccessToken = null;
      if (onFailure) onFailure();
    }
  });
}

/**
 * Trigger official Google Sign-In with Google Drive File scope
 */
export async function signInWithGoogleDrive(): Promise<{ user: User; accessToken: string }> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(firebaseAuth, googleProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Google Sign-In completed, but no Drive access token was returned.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

/**
 * Sign out of Google session
 */
export async function signOutGoogle(): Promise<void> {
  await signOut(firebaseAuth);
  cachedAccessToken = null;
}

export interface ThumbnailGenerationResult {
  blob: Blob;
  dataUrl: string;
  width: number;
  height: number;
  sizeBytes: number;
}

/**
 * Generates an ultra-compact low-resolution thumbnail (default 240x240px)
 * from a File or image source. Resulting JPEG is typically ~10-18 KB,
 * preserving visual identity while using minimal storage.
 */
export async function generateSmallThumbnail(
  source: File | string,
  maxDimension = 240,
): Promise<ThumbnailGenerationResult> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';

    let objectUrl: string | null = null;
    if (typeof source === 'string') {
      img.src = source;
    } else {
      objectUrl = URL.createObjectURL(source);
      img.src = objectUrl;
    }

    img.onload = () => {
      try {
        if (objectUrl) URL.revokeObjectURL(objectUrl);

        const origW = img.naturalWidth || img.width || 3000;
        const origH = img.naturalHeight || img.height || 3000;

        let targetW = origW;
        let targetH = origH;

        if (origW >= origH) {
          targetW = maxDimension;
          targetH = Math.max(1, Math.round((origH / origW) * maxDimension));
        } else {
          targetH = maxDimension;
          targetW = Math.max(1, Math.round((origW / origH) * maxDimension));
        }

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          throw new Error('Failed to create canvas 2D context for thumbnail.');
        }

        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, targetW, targetH);

        // Export as 65% quality JPEG for minimum payload
        const dataUrl = canvas.toDataURL('image/jpeg', 0.65);

        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error('Failed to generate thumbnail blob.'));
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
          0.65,
        );
      } catch (err) {
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };

    img.onerror = () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      reject(new Error('Failed to load image for thumbnail generation.'));
    };
  });
}

export interface DriveUploadResult {
  fileId: string;
  name: string;
  webViewLink?: string;
  thumbnailLink: string;
  directEmbedUrl: string;
}

/**
 * Uploads a thumbnail blob to the connected user's Google Drive via Drive v3 API.
 * Sets permission so the thumbnail image can be read/viewed by artists and admins.
 */
export async function uploadThumbnailToGoogleDrive(
  blob: Blob,
  releaseTitle: string,
  accessToken: string,
): Promise<DriveUploadResult> {
  const boundary = '-------WAVORA_DRIVE_MULTIPART_BOUNDARY';
  const cleanTitle = (releaseTitle || 'release')
    .replace(/[^a-zA-Z0-9_\- ]/g, '')
    .trim()
    .replace(/\s+/g, '_');
  const fileName = `wavora_thumb_${cleanTitle}_${Date.now()}.jpg`;

  const metadata = {
    name: fileName,
    mimeType: 'image/jpeg',
    description: `Wavora Live Low-Res Thumbnail for "${releaseTitle}". Backup to persist cover art display even if primary Cloudflare files are deleted.`,
    appProperties: {
      app: 'WavoraLive',
      purpose: 'coverArtThumbnail',
      uploadedAt: new Date().toISOString(),
    },
  };

  const metadataPart =
    `--${boundary}\r\n` +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    JSON.stringify(metadata) +
    '\r\n';

  const mediaHeader =
    `--${boundary}\r\n` +
    'Content-Type: image/jpeg\r\n\r\n';

  const footer = `\r\n--${boundary}--`;

  const blobArrayBuffer = await blob.arrayBuffer();
  const textEncoder = new TextEncoder();
  const metaBytes = textEncoder.encode(metadataPart);
  const mediaHeaderBytes = textEncoder.encode(mediaHeader);
  const footerBytes = textEncoder.encode(footer);

  const fullPayload = new Uint8Array(
    metaBytes.byteLength + mediaHeaderBytes.byteLength + blobArrayBuffer.byteLength + footerBytes.byteLength,
  );
  let offset = 0;
  fullPayload.set(metaBytes, offset);
  offset += metaBytes.byteLength;
  fullPayload.set(mediaHeaderBytes, offset);
  offset += mediaHeaderBytes.byteLength;
  fullPayload.set(new Uint8Array(blobArrayBuffer), offset);
  offset += blobArrayBuffer.byteLength;
  fullPayload.set(footerBytes, offset);

  // 1. Upload file to Google Drive
  const uploadRes = await fetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink,thumbnailLink',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: fullPayload,
    },
  );

  if (!uploadRes.ok) {
    const errorText = await uploadRes.text();
    let message = 'Failed to upload thumbnail to Google Drive.';
    try {
      const parsed = JSON.parse(errorText);
      if (parsed.error?.message) message = parsed.error.message;
    } catch {
      // ignore
    }
    throw new Error(message);
  }

  const fileData = (await uploadRes.json()) as {
    id: string;
    name: string;
    webViewLink?: string;
    thumbnailLink?: string;
  };

  // 2. Set permission to reader for anyone with link, so the thumbnail renders in <img> tags
  try {
    await fetch(`https://www.googleapis.com/drive/v3/files/${fileData.id}/permissions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        role: 'reader',
        type: 'anyone',
      }),
    });
  } catch (err) {
    console.warn('Could not set public permission on Google Drive file:', err);
  }

  // Google's direct CDN image rendering endpoint for Drive files
  const directEmbedUrl = `https://lh3.googleusercontent.com/d/${fileData.id}=w400`;

  return {
    fileId: fileData.id,
    name: fileData.name,
    webViewLink: fileData.webViewLink,
    thumbnailLink: fileData.thumbnailLink || directEmbedUrl,
    directEmbedUrl,
  };
}
