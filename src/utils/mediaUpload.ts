import { deleteObject, getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import { auth, storage } from '../firebase/client';

export interface UploadedMediaResult {
  mediaId: string;
  storagePath: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

export function isYouTubeUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return (
    lower.includes('youtube.com') ||
    lower.includes('youtu.be') ||
    lower.includes('youtube-nocookie.com')
  );
}

export function validateDirectMediaUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error('Please enter a valid video or file URL.');
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Please enter a valid http:// or https:// URL.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('URL must start with https:// or http://.');
  }
  if (isYouTubeUrl(trimmed)) {
    throw new Error('YouTube links are not permitted on NEXT STEP. Use a direct MP4/WebM/HLS or Firebase Storage URL.');
  }
  return trimmed;
}

export function resolvePlayableMediaUrl(pathOrUrl?: string): string {
  if (!pathOrUrl) return '';
  const trimmed = pathOrUrl.trim();
  if (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('data:')
  ) {
    if (isYouTubeUrl(trimmed)) return '';
    return trimmed;
  }
  // Legacy /api/media/stream/* paths cannot be served without a custom backend
  return '';
}

export async function deleteStorageMediaIfApplicable(storagePath?: string): Promise<void> {
  if (!storagePath) return;
  try {
    const isFirebaseUrl = storagePath.includes('firebasestorage.googleapis.com');
    const isBucketPath =
      storagePath.startsWith('courses/') ||
      storagePath.startsWith('recordings/') ||
      storagePath.startsWith('materials/') ||
      storagePath.startsWith('uploads/');
    if (isFirebaseUrl || isBucketPath) {
      await deleteObject(ref(storage, storagePath));
    }
  } catch {
    // Ignore missing object or external CDN URLs
  }
}

export async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function sanitizeSegment(raw: string): string {
  return (raw || 'general').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100);
}

export async function uploadMediaWithProgress(
  file: File | Blob,
  kind: 'video' | 'recording' | 'material' | 'image',
  courseId: string,
  _chapterId: string,
  _isFree: boolean,
  onProgress: (pct: number) => void,
  customFileName?: string,
): Promise<UploadedMediaResult> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in first before uploading files.');
  }

  const rawName = customFileName || (file instanceof File ? file.name : `${kind}_${Date.now()}.webm`);
  const safeName = sanitizeSegment(rawName);
  const safeCourse = sanitizeSegment(courseId);
  const mediaId = `${kind}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const mimeType =
    file.type ||
    (kind === 'video'
      ? 'video/mp4'
      : kind === 'recording'
        ? 'video/webm'
        : kind === 'material'
          ? 'application/pdf'
          : 'image/png');

  // Paths align strictly with /storage.rules
  const objectPath =
    kind === 'video'
      ? `courses/${safeCourse}/videos/${mediaId}_${safeName}`
      : kind === 'recording'
        ? `recordings/${safeCourse}/${mediaId}_${safeName}`
        : kind === 'material'
          ? `materials/${safeCourse}/${mediaId}_${safeName}`
          : `uploads/${user.uid}/${mediaId}_${safeName}`;

  const storageRef = ref(storage, objectPath);
  const task = uploadBytesResumable(storageRef, file, { contentType: mimeType });

  const downloadUrl = await new Promise<string>((resolve, reject) => {
    task.on(
      'state_changed',
      (snapshot) => {
        if (snapshot.totalBytes > 0) {
          onProgress(Math.min(99, Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100)));
        }
      },
      (err) => {
        reject(new Error(err.message || 'Firebase Storage upload failed.'));
      },
      async () => {
        try {
          const url = await getDownloadURL(task.snapshot.ref);
          onProgress(100);
          resolve(url);
        } catch (err) {
          reject(err instanceof Error ? err : new Error('Failed to resolve download URL.'));
        }
      },
    );
  });

  return {
    mediaId,
    storagePath: downloadUrl,
    fileName: rawName,
    mimeType,
    sizeBytes: file.size,
  };
}
