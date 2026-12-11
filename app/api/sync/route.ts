import { requireOwner } from '@/lib/auth';
import { syncBatch } from '@/lib/sync';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * The "Sync all" button. Body: { since?: ISO string }.
 * Each call works for ~50 s; the page keeps calling with the same `since` until remaining is 0.
 */
export async function POST(req: Request) {
  const denied = await requireOwner();
  if (denied) return denied;
  const body = (await req.json().catch(() => ({}))) as { since?: unknown };
  const since = typeof body.since === 'string' && !Number.isNaN(Date.parse(body.since)) ? new Date(body.since) : new Date();
  const result = await syncBatch(since, 50_000);
  return Response.json({ ...result, since: since.toISOString() });
}
