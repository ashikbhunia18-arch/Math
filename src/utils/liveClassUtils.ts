import { type Language, type LiveClass } from '../types/lms';

export function parseSafeDateMs(value: unknown): number {
  if (!value) return Number.NaN;
  if (typeof value === 'string') {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? ms : Number.NaN;
  }
  if (typeof value === 'object' && value !== null) {
    if ('toMillis' in value && typeof (value as { toMillis: () => number }).toMillis === 'function') {
      return (value as { toMillis: () => number }).toMillis();
    }
    if ('seconds' in value) {
      return Number((value as { seconds: number }).seconds || 0) * 1000;
    }
  }
  return Number.NaN;
}

export function formatSafeDateTime(value: unknown, lang: Language): string {
  const ms = parseSafeDateMs(value);
  if (!Number.isFinite(ms) || ms <= 0) {
    return typeof value === 'string' && value.trim()
      ? value.trim()
      : lang === 'bn'
        ? 'সময় নির্ধারিত নয়'
        : 'Time TBD';
  }
  try {
    return new Date(ms).toLocaleString(lang === 'bn' ? 'bn-BD' : 'en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  } catch {
    return new Date(ms).toLocaleString();
  }
}

export function sortLiveClasses(list: LiveClass[]): LiveClass[] {
  const rank = (status: LiveClass['status']): number =>
    status === 'live' ? 0 : status === 'scheduled' ? 1 : 2;

  return [...list].sort((a, b) => {
    const ra = rank(a.status);
    const rb = rank(b.status);
    if (ra !== rb) return ra - rb;

    const ma = parseSafeDateMs(a.scheduledAt);
    const mb = parseSafeDateMs(b.scheduledAt);
    const validA = Number.isFinite(ma);
    const validB = Number.isFinite(mb);

    if (validA && validB) {
      // Upcoming/live sorted soonest first; ended sorted newest first
      return ra === 2 ? mb - ma : ma - mb;
    }
    if (validA) return -1;
    if (validB) return 1;
    return 0;
  });
}
