const CLOUDINARY_CLOUD_NAME = 'yur0g98u';
const CLOUDINARY_UPLOAD_PRESET = '@Math@';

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
    throw new Error(
      'YouTube links are not permitted on NEXT STEP. Upload to Cloudinary or paste a direct MP4/WebM URL.',
    );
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
  return '';
}

export async function deleteStorageMediaIfApplicable(_storagePath?: string): Promise<void> {
  // Cloudinary unsigned clients only remove references in Firestore (no server secret required)
}

export async function triggerAdminVideoDownload(
  storagePath: string,
  title: string,
  idToken: string,
): Promise<string> {
  const cleanSource = (storagePath || '').trim();
  if (!cleanSource) {
    throw new Error('Video source is unavailable for download.');
  }
  const resp = await fetch('/api/media/admin-download-token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      source: cleanSource,
      title: (title || 'next_step_video').trim(),
    }),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    downloadUrl?: string;
    fileName?: string;
    error?: string;
  };
  if (!resp.ok || !data.downloadUrl) {
    throw new Error(data.error || 'Only Admin can download saved videos.');
  }

  const link = document.createElement('a');
  link.href = data.downloadUrl;
  link.download = data.fileName || 'next_step_video.mp4';
  link.rel = 'noopener noreferrer';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  setTimeout(() => {
    link.remove();
  }, 1500);

  return data.fileName || 'next_step_video.mp4';
}

export async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function uploadMediaWithProgress(
  file: File | Blob,
  kind: 'video' | 'recording' | 'material' | 'image',
  _courseId: string,
  _chapterId: string,
  _isFree: boolean,
  onProgress: (pct: number) => void,
  customFileName?: string,
): Promise<UploadedMediaResult> {
  const rawName =
    customFileName || (file instanceof File ? file.name : `${kind}_${Date.now()}.webm`);
  const mimeType =
    file.type ||
    (kind === 'video'
      ? 'video/mp4'
      : kind === 'recording'
        ? 'video/webm'
        : kind === 'material'
          ? 'application/pdf'
          : 'image/png');

  const resourceType = kind === 'video' || kind === 'recording' ? 'video' : 'auto';
  const endpoint = `https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD_NAME}/${resourceType}/upload`;

  const formData = new FormData();
  formData.append('file', file, rawName);
  formData.append('upload_preset', CLOUDINARY_UPLOAD_PRESET);

  const responseData = await new Promise<{
    secure_url?: string;
    public_id?: string;
    bytes?: number;
    error?: { message?: string };
  }>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', endpoint);

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        onProgress(Math.min(99, Math.round((ev.loaded / ev.total) * 100)));
      }
    };

    xhr.onload = () => {
      try {
        const parsed = JSON.parse(xhr.responseText || '{}') as {
          secure_url?: string;
          public_id?: string;
          bytes?: number;
          error?: { message?: string };
        };
        if (xhr.status >= 200 && xhr.status < 300 && parsed.secure_url) {
          onProgress(100);
          resolve(parsed);
        } else {
          reject(
            new Error(
              parsed.error?.message ||
                `Cloudinary upload failed (HTTP ${xhr.status}). Verify upload_preset "${CLOUDINARY_UPLOAD_PRESET}" is unsigned.`,
            ),
          );
        }
      } catch {
        reject(new Error(`Cloudinary upload failed (HTTP ${xhr.status}).`));
      }
    };

    xhr.onerror = () => {
      reject(new Error('Network error while uploading to Cloudinary.'));
    };

    xhr.send(formData);
  });

  const secureUrl = validateDirectMediaUrl(responseData.secure_url || '');

  return {
    mediaId: responseData.public_id || `${kind}_${Date.now()}`,
    storagePath: secureUrl,
    fileName: rawName,
    mimeType,
    sizeBytes: responseData.bytes || file.size,
  };
}
