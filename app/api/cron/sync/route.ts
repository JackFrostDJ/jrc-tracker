import { syncBatch } from '@/lib/sync';

export const dynamic = 'force-dynamic';
// Hobby allows up to 300 s with fluid compute (on by default for new projects).
export const maxDuration = 300;

/**
 * Daily automatic sync, triggered by Vercel Cron (see vercel.json).
 * Vercel sends `Authorization: Bearer $CRON_SECRET`. Titles not reached today go first tomorrow;
 * anything synced in the last 45 minutes (e.g. by Sync all) is skipped.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const result = await syncBatch(260_000);
  console.log('Daily sync', result);
  return Response.json(result);
}
