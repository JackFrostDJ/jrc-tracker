import { requireOwner } from '@/lib/auth';
import { updateOwnerFields } from '@/lib/db';
import { parseProgress, parseRating } from '@/lib/view';

/** Body: { myRating?: number | null, progress?: { st, season?, num? }, lgbt?: true | false | null (null = automatic) } */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const denied = await requireOwner();
  if (denied) return denied;
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id)) return Response.json({ error: 'Bad id' }, { status: 400 });
  const body = (await req.json().catch(() => null)) as { myRating?: unknown; progress?: unknown; lgbt?: unknown } | null;
  if (!body) return Response.json({ error: 'Bad request' }, { status: 400 });

  const fields: Parameters<typeof updateOwnerFields>[1] = {};
  if ('myRating' in body) {
    const r = parseRating(body.myRating);
    if (r === undefined) return Response.json({ error: 'Rating must be 0.5–5 in half steps' }, { status: 400 });
    fields.myRating = r;
  }
  if ('progress' in body) {
    const p = parseProgress(body.progress);
    if (!p) return Response.json({ error: 'Bad progress' }, { status: 400 });
    fields.progress = p;
  }
  if ('lgbt' in body) {
    if (body.lgbt !== null && typeof body.lgbt !== 'boolean') return Response.json({ error: 'Bad LGBT+ value' }, { status: 400 });
    fields.lgbt = body.lgbt as boolean | null;
  }
  await updateOwnerFields(id, fields);
  return Response.json({ ok: true });
}
