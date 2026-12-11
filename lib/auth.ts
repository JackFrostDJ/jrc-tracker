import 'server-only';
import { SignJWT, jwtVerify } from 'jose';
import bcrypt from 'bcryptjs';
import { cookies } from 'next/headers';

const COOKIE = 'jrc_session';
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days

function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error('AUTH_SECRET must be set to at least 32 characters');
  return new TextEncoder().encode(s);
}

export async function checkCredentials(email: string, password: string): Promise<boolean> {
  const ownerEmail = process.env.OWNER_EMAIL?.trim().toLowerCase();
  const hashB64 = process.env.OWNER_PASSWORD_HASH_B64;
  if (!ownerEmail || !hashB64) return false;
  const hash = Buffer.from(hashB64, 'base64').toString('utf8');
  // Always run bcrypt so a wrong email takes as long as a wrong password.
  const ok = await bcrypt.compare(password, hash);
  return ok && email.trim().toLowerCase() === ownerEmail;
}

export async function startSession() {
  const token = await new SignJWT({ role: 'owner' })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(secret());
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: MAX_AGE,
  });
}

export async function endSession() {
  (await cookies()).delete(COOKIE);
}

export async function isOwner(): Promise<boolean> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(token, secret());
    return payload.role === 'owner';
  } catch {
    return false;
  }
}

/** For API routes: returns a 401 response when the caller is not the owner, else null. */
export async function requireOwner(): Promise<Response | null> {
  return (await isOwner()) ? null : Response.json({ error: 'Owner login required' }, { status: 401 });
}
