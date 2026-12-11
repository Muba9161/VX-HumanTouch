import { cookies } from 'next/headers';
import { cache } from 'react';
import { redirect } from 'next/navigation';
import { getServerEnv } from '@/server/config/env';
import { ForbiddenError, UnauthorizedError } from '@/server/lib/http';
import { identify, type Caller } from './identity';
import { readSession, SESSION_COOKIE } from './session';

/**
 * Who is calling. Two ways in:
 *  - `Authorization: token <t>` (or Bearer): the employee CLI, CI workflows,
 *    vorldx-hub and the hub sync engine. Forgejo says whose token it is.
 *  - the `vx_session` cookie: people in a browser, signed in with Forgejo.
 * Browser requests that change something must come from this site (Origin).
 */

function readCookie(header: string | null, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return undefined;
}

function bearer(req: Request): { kind: 'token' | 'bearer'; value: string } | null {
  const header = req.headers.get('authorization')?.trim();
  if (!header) return null;
  const m = /^(token|bearer)\s+([A-Za-z0-9._~+/=-]{20,512})$/i.exec(header);
  if (!m) throw new UnauthorizedError('The Authorization header is not a token.');
  return { kind: m[1].toLowerCase() === 'bearer' ? 'bearer' : 'token', value: m[2] };
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function checkSameOrigin(req: Request): void {
  if (SAFE_METHODS.has(req.method)) return;
  const expected = new URL(getServerEnv().VX_PUBLIC_URL).origin;
  const origin = req.headers.get('origin');
  if (origin ? origin === expected : req.headers.get('sec-fetch-site') === 'same-origin') return;
  throw new ForbiddenError("This request did not come from the hub's own pages.");
}

export async function callerFromRequest(req: Request): Promise<Caller | null> {
  const token = bearer(req);
  if (token) return { ...(await identify(token)), auth: token, via: 'token' };
  const session = await readSession(readCookie(req.headers.get('cookie'), SESSION_COOKIE));
  if (!session) return null;
  checkSameOrigin(req);
  return { ...(await identify(session.auth)), auth: session.auth, via: 'session' };
}

export async function requireCaller(req: Request): Promise<Caller> {
  const caller = await callerFromRequest(req);
  if (!caller) throw new UnauthorizedError();
  return caller;
}

/** For server components: the signed-in person, or null (looked up once per request). */
export const pageCaller = cache(async (): Promise<Caller | null> => {
  const jar = await cookies();
  const session = await readSession(jar.get(SESSION_COOKIE)?.value);
  if (!session) return null;
  try {
    return { ...(await identify(session.auth)), auth: session.auth, via: 'session' };
  } catch (err) {
    if (err instanceof UnauthorizedError) return null;
    throw err;
  }
});

export function loginPath(next: string): string {
  return `/vorldx/auth/login?next=${encodeURIComponent(next)}`;
}

/** For server components: the signed-in person; otherwise off to sign in, then back to `next`. */
export async function requirePageCaller(next: string): Promise<Caller> {
  const caller = await pageCaller();
  if (!caller) redirect(loginPath(next));
  return caller;
}
