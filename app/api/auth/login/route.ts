import { checkCredentials, startSession } from '@/lib/auth';
import { sleep } from '@/lib/http';

export async function POST(req: Request) {
  let body: { email?: unknown; password?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'Bad request' }, { status: 400 });
  }
  const email = typeof body.email === 'string' ? body.email : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (email && password && (await checkCredentials(email, password))) {
    await startSession();
    return Response.json({ ok: true });
  }
  await sleep(800); // slows down password guessing
  return Response.json({ error: 'That email and password don’t match.' }, { status: 401 });
}
