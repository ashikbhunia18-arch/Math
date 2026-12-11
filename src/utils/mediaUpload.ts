import { apiFetch, auth } from '../firebase/client';

export interface UploadedMediaResult {
  mediaId: string;
  storagePath: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
}

const CHUNK_SIZE_BYTES = 4 * 1024 * 1024; // 4 MB chunks — safely below Cloud Run 32 MB request limit

function sendChunkXhr(
  url: string,
  token: string,
  payload: Blob,
  headers: Record<string, string>,
  onBytesProgress: (loaded: number) => void,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url, true);
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    for (const [key, val] of Object.entries(headers)) {
      xhr.setRequestHeader(key, val);
    }
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable) {
        onBytesProgress(ev.loaded);
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(xhr.responseText);
      } else {
        try {
          const parsed = JSON.parse(xhr.responseText) as { error?: string };
          reject(new Error(parsed.error || `Upload failed (HTTP ${xhr.status})`));
        } catch {
          reject(new Error(`Upload failed (HTTP ${xhr.status})`));
        }
      }
    };
    xhr.onerror = () => reject(new Error('Network error during file upload.'));
    xhr.send(payload);
  });
}

export async function uploadMediaWithProgress(
  file: File,
  kind: 'video' | 'material' | 'image',
  courseId: string,
  chapterId: string,
  isFree: boolean,
  onProgress: (pct: number) => void,
): Promise<UploadedMediaResult> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in first before uploading files.');
  }
  const token = await user.getIdToken();
  const mimeType =
    file.type ||
    (kind === 'video' ? 'video/mp4' : kind === 'material' ? 'application/pdf' : 'image/png');

  if (file.size <= CHUNK_SIZE_BYTES) {
    const rawResp = await sendChunkXhr(
      '/api/media/upload',
      token,
      file,
      {
        'Content-Type': 'application/octet-stream',
        'x-media-kind': kind,
        'x-file-name': encodeURIComponent(file.name),
        'x-mime-type': mimeType,
        'x-course-id': courseId || 'general',
        'x-chapter-id': chapterId || 'general',
        'x-is-free': String(isFree),
      },
      (loaded) => {
        if (file.size > 0) {
          onProgress(Math.min(100, Math.round((loaded / file.size) * 100)));
        }
      },
    );
    onProgress(100);
    return JSON.parse(rawResp) as UploadedMediaResult;
  }

  // Multi-chunk upload for large videos / files
  const initResp = await apiFetch('/api/media/upload-init', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      kind,
      fileName: file.name,
      mimeType,
      courseId: courseId || 'general',
      chapterId: chapterId || 'general',
      isFree,
      totalBytes: file.size,
    }),
  });
  const initData = (await initResp.json()) as { uploadId?: string; error?: string };
  if (!initResp.ok || !initData.uploadId) {
    throw new Error(initData.error || 'Could not initialize chunked upload.');
  }

  const uploadId = initData.uploadId;
  let offset = 0;

  while (offset < file.size) {
    const freshToken = await user.getIdToken();
    const sliceEnd = Math.min(file.size, offset + CHUNK_SIZE_BYTES);
    const chunk = file.slice(offset, sliceEnd);
    const currentOffset = offset;

    await sendChunkXhr(
      `/api/media/upload-chunk/${encodeURIComponent(uploadId)}`,
      freshToken,
      chunk,
      { 'Content-Type': 'application/octet-stream' },
      (chunkLoaded) => {
        const totalLoaded = currentOffset + chunkLoaded;
        onProgress(Math.min(99, Math.round((totalLoaded / file.size) * 100)));
      },
    );
    offset = sliceEnd;
    onProgress(Math.min(99, Math.round((offset / file.size) * 100)));
  }

  const compResp = await apiFetch(`/api/media/upload-complete/${encodeURIComponent(uploadId)}`, {
    method: 'POST',
  });
  const compData = (await compResp.json()) as UploadedMediaResult & { error?: string };
  if (!compResp.ok) {
    throw new Error(compData.error || 'Failed to finalize uploaded file.');
  }
  onProgress(100);
  return compData;
}
