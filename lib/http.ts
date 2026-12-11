export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class HttpError extends Error {
  constructor(public status: number, public url: string) {
    super(`HTTP ${status} from ${new URL(url).host}`);
  }
}

/** fetch + JSON with a timeout, one retry on 429/5xx, and no caching. */
export async function getJson<T>(url: string, init: RequestInit = {}, timeoutMs = 15000): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, { ...init, signal: ctrl.signal, cache: 'no-store' });
      if ((res.status === 429 || res.status >= 500) && attempt === 0) {
        await sleep(res.status === 429 ? 1500 : 600);
        continue;
      }
      if (!res.ok) throw new HttpError(res.status, url);
      return (await res.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  }
}

/** Runs async work at most once per `gapMs`, for APIs with tight rate limits (Jikan: 3/s). */
export function throttle(gapMs: number) {
  let next = 0;
  return async <T>(fn: () => Promise<T>): Promise<T> => {
    const now = Date.now();
    const wait = Math.max(0, next - now);
    next = Math.max(now, next) + gapMs;
    if (wait) await sleep(wait);
    return fn();
  };
}

export const stripHtml = (s: string | null | undefined) =>
  (s ?? '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/** Keeps a description to its first ~3 sentences / 420 chars so cards stay even. */
export function shortDescription(s: string) {
  const clean = s.replace(/\s*\(Source:[^)]*\)\s*$/i, '').replace(/\[Written by MAL Rewrite\]/i, '').trim();
  if (clean.length <= 420) return clean;
  const cut = clean.slice(0, 420);
  const end = cut.lastIndexOf('. ');
  return (end > 200 ? cut.slice(0, end + 1) : cut.replace(/\s+\S*$/, '') + '…').trim();
}

export const round1 = (n: number) => Math.round(n * 10) / 10;

export function uniq(list: string[], max = 8): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of list) {
    const v = raw?.trim();
    if (!v) continue;
    const key = v.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(v);
    if (out.length >= max) break;
  }
  return out;
}
