import 'server-only';
import { fetchDetails } from './catalog';
import { countStale, saveSynced, stalest, touchSynced } from './db';
import { compareReleases, progressAfter } from './releases';

export interface SyncResult {
  synced: number;
  updated: number;
  failed: number;
  remaining: number;
}

/**
 * Re-fetches metadata for titles last synced before `since`, oldest first, until the time budget runs out.
 * Titles whose status or episode/chapter counts changed get the UPDATED banner.
 * Call again with the same `since` until `remaining` is 0.
 */
export async function syncBatch(since: Date, budgetMs: number): Promise<SyncResult> {
  const started = Date.now();
  const out: SyncResult = { synced: 0, updated: 0, failed: 0, remaining: 0 };
  while (Date.now() - started < budgetMs) {
    const rows = await stalest(since, 5);
    if (!rows.length) break;
    for (const row of rows) {
      if (Date.now() - started >= budgetMs) break;
      try {
        const fresh = await fetchDetails(row.source, row.source_id);
        const change = compareReleases(row.meta, fresh.meta, fresh.tab);
        await saveSynced(row, fresh, change.updated, progressAfter(row.progress ?? { st: 'none' }, change));
        if (change.updated) out.updated++;
        out.synced++;
      } catch (err) {
        console.error(`Sync failed for ${row.source}:${row.source_id}`, err);
        await touchSynced(row.id); // don't retry it again in this run
        out.failed++;
      }
    }
  }
  out.remaining = await countStale(since);
  return out;
}
