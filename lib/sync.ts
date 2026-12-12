import 'server-only';
import { fetchDetails } from './catalog';
import { countStale, saveSynced, stalest, touchSynced, type TitleRow } from './db';
import { compareReleases, progressAfter } from './releases';

export interface SyncResult {
  synced: number;
  updated: number;
  failed: number;
  remaining: number;
}

/** Titles synced more recently than this are skipped — saves calls when Sync all is pressed again. */
export const FRESH_FOR_MS = 45 * 60 * 1000;
/** Titles refreshed at the same time. Kept small to stay inside each site's rate limits. */
const PARALLEL = 4;
/** One title may take at most this long (slow sites, IMDb shows with many seasons…). */
const PER_TITLE_MS = 25_000;

export const staleCutoff = () => new Date(Date.now() - FRESH_FOR_MS);

async function syncOne(row: TitleRow): Promise<'synced' | 'updated' | 'failed'> {
  try {
    const fresh = await Promise.race([
      fetchDetails(row.source, row.source_id),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timed out')), PER_TITLE_MS)),
    ]);
    const change = compareReleases(row.meta, fresh.meta, fresh.tab);
    await saveSynced(row, fresh, change.updated, progressAfter(row.progress ?? { st: 'none' }, change));
    return change.updated ? 'updated' : 'synced';
  } catch (err) {
    console.error(`Sync failed for ${row.source}:${row.source_id}`, err instanceof Error ? err.message : err);
    await touchSynced(row.id).catch(() => {}); // skip it for the next 45 minutes instead of retrying now
    return 'failed';
  }
}

/**
 * Refreshes titles not synced in the last 45 minutes, oldest first, a few at a time,
 * until the time budget runs out. Titles with a new release get the UPDATED banner.
 * Call again until `remaining` is 0. No new title starts once the budget is spent,
 * and each one is capped, so a call always finishes within budget + PER_TITLE_MS.
 */
export async function syncBatch(budgetMs: number): Promise<SyncResult> {
  const started = Date.now();
  const cutoff = staleCutoff();
  const out: SyncResult = { synced: 0, updated: 0, failed: 0, remaining: 0 };
  while (Date.now() - started < budgetMs) {
    const rows = await stalest(cutoff, PARALLEL);
    if (!rows.length) break;
    const results = await Promise.all(rows.map(syncOne));
    for (const r of results) {
      if (r === 'failed') out.failed++;
      else out.synced++;
      if (r === 'updated') out.updated++;
    }
  }
  out.remaining = await countStale(cutoff);
  return out;
}
