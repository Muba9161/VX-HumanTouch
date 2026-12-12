import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { identify } from '@/server/auth/identity';
import { checkCallback, exchangeCode, OAUTH_COOKIE } from '@/server/auth/oauth';
import {
  cookieSecure,
  createSession,
  EXEC_HINT_COOKIE,
  SESSION_COOKIE,
} from '@/server/auth/session';
import { getServerEnv } from '@/server/config/env';
import { AppError } from '@/server/lib/http';

export const dynamic = 'force-dynamic';

function failed(reason: string): NextResponse {
  const base = getServerEnv().VX_PUBLIC_URL.replace(/\/$/, '');
  return NextResponse.redirect(`${base}/vorldx/auth/error?reason=${reason}`, 303);
}

/** Back from Forgejo: check the state, swap the code for tokens, start a session. */
export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const jar = await cookies();
  if (params.get('error')) return failed('denied');
  try {
    const { verifier, next } = checkCallback(jar.get(OAUTH_COOKIE)?.value, params.get('state'));
    const code = params.get('code');
    if (!code) return failed('expired');
    const tokens = await exchangeCode(code, verifier);
    const who = await identify({ kind: 'bearer', value: tokens.accessToken });
    const session = await createSession(tokens, who);
    const base = getServerEnv().VX_PUBLIC_URL.replace(/\/$/, '');
    const res = NextResponse.redirect(`${base}${next}`, 303);
    const secure = cookieSecure();
    res.cookies.set(SESSION_COOKIE, session.cookie, {
      httpOnly: true,
      secure,
      sameSite: 'lax',
      path: '/',
      expires: session.expiresAt,
    });
    // A display hint for Forgejo's pages only; every admin request is checked on the server.
    if (who.isExec)
      res.cookies.set(EXEC_HINT_COOKIE, '1', {
        httpOnly: false,
        secure,
        sameSite: 'lax',
        path: '/',
        expires: session.expiresAt,
      });
    else res.cookies.delete(EXEC_HINT_COOKIE);
    res.cookies.set(OAUTH_COOKIE, '', { path: '/vorldx/auth', maxAge: 0 });
    return res;
  } catch (err) {
    console.error('[auth] callback failed:', err instanceof Error ? err.message : err);
    return failed(err instanceof AppError && err.status === 403 ? 'disabled' : 'expired');
  }
}
