import { isOwner, requireOwner } from '@/lib/auth';
import { fetchDetails } from '@/lib/catalog';
import { deleteTitles, existingKeys, insertTitle, listTitles } from '@/lib/db';
import { forViewer, isSource, parseProgress, parseRating } from '@/lib/view';

export const dynamic = 'force-dynamic';
export const maxDuration = 300; // adding several titles fetches each one's full details

export async function GET() {
  const owner = await isOwner();
  const titles = await listTitles();
  return Response.json({ titles: titles.map((t) => forViewer(t, owner)), owner });
}

/**
 * Body: { items: [{ source, sourceId, rating: number | null, status?: 'none' | 'prog' | 'done', season?, num? }] }.
 * season/num set where Joel is up to when status is 'prog' (num = episode, or chapter for webtoons).
 * seasonsWatched (from an import line like "Title S3"): for a show with more seasons than that,
 * Joel is set to Watching at the next season's first episode instead of Finished.
 * Without a status, a rating means "finished" and no rating means "not started".
 * A rating is only kept when the status isn't "none".
 */
export async function POST(req: Request) {
  const denied = await requireOwner();
  if (denied) return denied;
  const body = (await req.json().catch(() => null)) as { items?: unknown } | null;
  const items = Array.isArray(body?.items) ? body.items.slice(0, 25) : [];
  const have = await existingKeys();
  const added: string[] = [];
  const failed: string[] = [];
  for (const raw of items) {
    const it = raw as { source?: unknown; sourceId?: unknown; rating?: unknown; status?: unknown; season?: unknown; num?: unknown; seasonsWatched?: unknown };
    const parsed = parseRating(it.rating ?? null);
    const status = it.status === 'none' || it.status === 'prog' || it.status === 'done' ? it.status : parsed == null ? 'none' : 'done';
    const rating = status === 'none' ? null : parsed;
    const progress = parseProgress({ st: status, season: it.season, num: it.num });
    if (!isSource(it.source) || typeof it.sourceId !== 'string' || rating === undefined || !progress) {
      failed.push(String(it.sourceId ?? '?'));
      continue;
    }
    if (have.has(`${it.source}:${it.sourceId}`)) continue;
    try {
      const f = await fetchDetails(it.source, it.sourceId);
      // Movies have no "in progress"; webtoons have chapters but no seasons.
      let fitted: typeof progress =
        progress.st !== 'prog' ? progress : f.tab === 'movies' ? { st: 'none' } : f.tab === 'webtoons' ? { st: 'prog', num: progress.num } : { ...progress, season: progress.season ?? 1 };
      const watchedTo = Number(it.seasonsWatched);
      if (fitted.st === 'done' && f.tab === 'shows' && Number.isInteger(watchedTo) && watchedTo > 0 && f.meta.seasons.length > watchedTo) {
        const next = f.meta.seasons.find((s) => s.number > watchedTo);
        if (next) fitted = { st: 'prog', season: next.number, num: 1 };
      }
      await insertTitle(it.source, it.sourceId, f, fitted.st === 'none' ? null : rating, fitted);
      added.push(f.meta.title);
    } catch (err) {
      console.error('Add failed', it.source, it.sourceId, err);
      failed.push(String(it.sourceId));
    }
  }
  return Response.json({ added, failed });
}

/** Body: { ids: number[] } */
export async function DELETE(req: Request) {
  const denied = await requireOwner();
  if (denied) return denied;
  const body = (await req.json().catch(() => null)) as { ids?: unknown } | null;
  const ids = Array.isArray(body?.ids) ? body.ids.filter((n): n is number => Number.isInteger(n)) : [];
  await deleteTitles(ids);
  return Response.json({ deleted: ids.length });
}
