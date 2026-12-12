import { requireOwner } from '@/lib/auth';
import { syncBatch } from '@/lib/sync';

export const dynamic = 'force-dynamic';
export const maxDuration = 150;

/**
 * The "Sync all" button. Each call works for ~2 minutes; the page keeps calling until remaining is 0.
 * Titles synced in the last 45 minutes are skipped, so pressing it again carries on where it stopped.
 */
export async function POST() {
  const denied = await requireOwner();
  if (denied) return denied;
  return Response.json(await syncBatch(110_000));
}
