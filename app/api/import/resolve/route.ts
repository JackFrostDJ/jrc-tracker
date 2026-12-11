import { requireOwner } from '@/lib/auth';
import { searchForImport } from '@/lib/catalog';
import { existingKeys } from '@/lib/db';
import { rankCandidates } from '@/lib/match';
import { imdbIdFrom } from '@/lib/providers/omdb';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

const PER_ITEM_MS = 40_000;

/**
 * Body: { items: [{ title, year?, hint? }] } (at most 5 per call — the page sends batches).
 * Looks the items up in parallel. Returns, in the same order: { candidates, best, error? }.
 */
export async function POST(req: Request) {
  const denied = await requireOwner();
  if (denied) return denied;
  const body = (await req.json().catch(() => null)) as { items?: unknown } | null;
  const raw = Array.isArray(body?.items) ? body.items.slice(0, 5) : [];
  const have = await existingKeys();

  const results = await Promise.all(
    raw.map(async (r) => {
      const it = r as { title?: unknown; year?: unknown; hint?: unknown };
      const title = typeof it.title === 'string' ? it.title.trim().slice(0, 120) : '';
      if (!title) return { candidates: [], best: null, error: 'Empty title' };
      const want = {
        title,
        year: typeof it.year === 'string' ? it.year : undefined,
        hint: typeof it.hint === 'string' ? it.hint.slice(0, 40) : undefined,
      };
      const timedOut = new Promise<null>((res) => setTimeout(() => res(null), PER_ITEM_MS));
      const found = await Promise.race([searchForImport(want).catch(() => null), timedOut]);
      if (!found) return { candidates: [], best: null, error: 'Search timed out' };
      const ranked = rankCandidates(found.results, want);
      // A pasted IMDb link names the exact title, so its single hit is the match.
      if (imdbIdFrom(title) && ranked.candidates.length) ranked.best = 0;
      return {
        candidates: ranked.candidates.map((c) => ({ ...c, alreadyAdded: have.has(`${c.source}:${c.sourceId}`) })),
        best: ranked.best,
        error: found.failed ? 'Search failed' : undefined,
      };
    }),
  );
  return Response.json({ results });
}
