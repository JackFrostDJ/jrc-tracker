import { requireOwner } from '@/lib/auth';
import { searchAll } from '@/lib/catalog';
import { existingKeys } from '@/lib/db';
import { isTab } from '@/lib/view';

export const dynamic = 'force-dynamic';

/** GET /api/search?q=attack&tabs=movies,shows,webtoons — owner only. */
export async function GET(req: Request) {
  const denied = await requireOwner();
  if (denied) return denied;
  const url = new URL(req.url);
  const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
  const tabs = (url.searchParams.get('tabs') ?? 'movies,shows,webtoons').split(',').filter(isTab);
  if (q.length < 2 || !tabs.length) return Response.json({ results: [], errors: [] });
  const [{ results, errors }, have] = await Promise.all([searchAll(q, tabs), existingKeys()]);
  return Response.json({
    results: results.map((r) => ({ ...r, alreadyAdded: have.has(`${r.source}:${r.sourceId}`) })),
    errors,
  });
}
