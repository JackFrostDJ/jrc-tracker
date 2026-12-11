import { getJson, round1 } from '../http';

/**
 * MyDramaList ratings through a Kuryana deployment (https://github.com/tbdsux/kuryana).
 * MDL has no public API for new keys, so this is a scraper: everything here is best-effort,
 * and callers fall back to the TMDB rating when it returns null.
 */
const base = () => process.env.KURYANA_URL?.trim().replace(/\/$/, '') || null;

type Loose = Record<string, unknown>;
const isObj = (v: unknown): v is Loose => !!v && typeof v === 'object' && !Array.isArray(v);

/** Finds the first array of objects that look like search hits (have a slug and a title). */
function findHits(v: unknown, depth = 0): Loose[] {
  if (depth > 4) return [];
  if (Array.isArray(v)) {
    const hits = v.filter((x): x is Loose => isObj(x) && typeof x.slug === 'string');
    if (hits.length) return hits;
    return v.flatMap((x) => findHits(x, depth + 1));
  }
  if (isObj(v)) return Object.values(v).flatMap((x) => findHits(x, depth + 1));
  return [];
}

function findRating(v: unknown, depth = 0): number | null {
  if (depth > 4 || !isObj(v)) return null;
  for (const key of ['rating', 'score']) {
    const n = Number(v[key]);
    if (v[key] != null && Number.isFinite(n) && n > 0 && n <= 10) return n;
  }
  for (const child of Object.values(v)) {
    const n = findRating(child, depth + 1);
    if (n != null) return n;
  }
  return null;
}

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

export async function mdlRating(titles: string[], year: string): Promise<number | null> {
  const b = base();
  if (!b) return null;
  for (const title of titles.filter(Boolean)) {
    try {
      const res = await getJson<unknown>(`${b}/v2/search?q=${encodeURIComponent(title)}&page=1`, {}, 20000);
      const hits = findHits(res);
      if (!hits.length) continue;
      const want = norm(title);
      const y = Number(year.slice(0, 4));
      const scored = hits.map((h) => {
        const t = norm(String(h.title ?? ''));
        const hy = Number(h.year);
        return { h, score: (t === want ? 2 : t.includes(want) || want.includes(t) ? 1 : 0) + (y && hy === y ? 2 : 0) };
      });
      scored.sort((a, b2) => b2.score - a.score);
      if (scored[0].score < 2) continue; // not confident it's the same title
      const direct = Number(scored[0].h.rating);
      const rating =
        Number.isFinite(direct) && direct > 0
          ? direct
          : findRating(await getJson<unknown>(`${b}/v2/dramas/${encodeURIComponent(String(scored[0].h.slug))}`, {}, 20000));
      return rating != null ? round1(rating / 2) : null;
    } catch {
      // try the next title spelling
    }
  }
  return null;
}
