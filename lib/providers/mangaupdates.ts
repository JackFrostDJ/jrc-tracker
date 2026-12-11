import { getJson } from '../http';

/**
 * MangaUpdates public v1 API (no key). AniList has no chapter count for ongoing series,
 * so this fills in the latest chapter number. Best-effort: returns null on any miss.
 */
const BASE = 'https://api.mangaupdates.com/v1';
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

export async function latestChapter(titles: string[], year: string): Promise<number | null> {
  for (const title of titles.filter(Boolean)) {
    try {
      const res = await getJson<{ results?: { record: { series_id: number; title: string; year?: string } }[] }>(`${BASE}/series/search`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ search: title, perpage: 5 }),
      });
      const want = norm(title);
      const y = year.slice(0, 4);
      const hit =
        res.results?.find((r) => norm(r.record.title) === want && (!y || r.record.year === y)) ??
        res.results?.find((r) => norm(r.record.title) === want);
      if (!hit) continue;
      const series = await getJson<{ latest_chapter?: number | string | null }>(`${BASE}/series/${hit.record.series_id}`);
      const n = Number(series.latest_chapter);
      return Number.isFinite(n) && n > 0 ? n : null;
    } catch {
      // try the next spelling
    }
  }
  return null;
}
