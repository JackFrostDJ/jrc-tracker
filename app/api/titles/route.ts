import { isOwner, requireOwner } from '@/lib/auth';
import { fetchDetails } from '@/lib/catalog';
import { deleteTitles, existingKeys, insertTitle, listTitles } from '@/lib/db';
import { forViewer, isSource, parseRating } from '@/lib/view';

export const dynamic = 'force-dynamic';
export const maxDuration = 300; // adding several titles fetches each one's full details

export async function GET() {
  const owner = await isOwner();
  const titles = await listTitles();
  return Response.json({ titles: titles.map((t) => forViewer(t, owner)), owner });
}

/** Body: { items: [{ source, sourceId, rating: number | null }] } — rating null means "not seen yet". */
export async function POST(req: Request) {
  const denied = await requireOwner();
  if (denied) return denied;
  const body = (await req.json().catch(() => null)) as { items?: unknown } | null;
  const items = Array.isArray(body?.items) ? body.items.slice(0, 20) : [];
  const have = await existingKeys();
  const added: string[] = [];
  const failed: string[] = [];
  for (const raw of items) {
    const it = raw as { source?: unknown; sourceId?: unknown; rating?: unknown };
    const rating = parseRating(it.rating ?? null);
    if (!isSource(it.source) || typeof it.sourceId !== 'string' || rating === undefined) {
      failed.push(String(it.sourceId ?? '?'));
      continue;
    }
    if (have.has(`${it.source}:${it.sourceId}`)) continue;
    try {
      const f = await fetchDetails(it.source, it.sourceId);
      // Giving a rating while adding means you've seen it.
      await insertTitle(it.source, it.sourceId, f, rating, rating == null ? { st: 'none' } : { st: 'done' });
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
