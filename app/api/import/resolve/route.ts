import { requireOwner } from '@/lib/auth';
import { searchAll } from '@/lib/catalog';
import { existingKeys } from '@/lib/db';
import { rankCandidates } from '@/lib/match';
import { TABS } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Body: { items: [{ title, year?, hint? }] } (at most 5 per call — the page sends them in batches).
 * Returns, in the same order: { candidates, best } — best is the index of a confident match or null.
 */
export async function POST(req: Request) {
  const denied = await requireOwner();
  if (denied) return denied;
  const body = (await req.json().catch(() => null)) as { items?: unknown } | null;
  const raw = Array.isArray(body?.items) ? body.items.slice(0, 5) : [];
  const have = await existingKeys();

  const results = [];
  for (const r of raw) {
    const it = r as { title?: unknown; year?: unknown; hint?: unknown };
    const title = typeof it.title === 'string' ? it.title.trim().slice(0, 120) : '';
    if (title.length < 1) {
      results.push({ candidates: [], best: null, error: 'Empty title' });
      continue;
    }
    const want = {
      title,
      year: typeof it.year === 'string' ? it.year : undefined,
      hint: typeof it.hint === 'string' ? it.hint.slice(0, 40) : undefined,
    };
    try {
      const { results: found, errors } = await searchAll(title, TABS);
      const ranked = rankCandidates(found, want);
      results.push({
        candidates: ranked.candidates.map((c) => ({ ...c, alreadyAdded: have.has(`${c.source}:${c.sourceId}`) })),
        best: ranked.best,
        error: !found.length && errors.length ? 'Search failed' : undefined,
      });
    } catch {
      results.push({ candidates: [], best: null, error: 'Search failed' });
    }
  }
  return Response.json({ results });
}
