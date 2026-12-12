import { NextResponse } from 'next/server';
import { beginLogin, OAUTH_COOKIE } from '@/server/auth/oauth';
import { cookieSecure } from '@/server/auth/session';

export const dynamic = 'force-dynamic';

/** Off to Forgejo's own sign-in (it returns at once when already signed in there). */
export async function GET(req: Request) {
  const next = new URL(req.url).searchParams.get('next');
  const { url, cookie } = beginLogin(next);
  const res = NextResponse.redirect(url, 303);
  res.cookies.set(OAUTH_COOKIE, cookie, {
    httpOnly: true,
    secure: cookieSecure(),
    sameSite: 'lax',
    path: '/vorldx/auth',
    maxAge: 600,
  });
  return res;
}
