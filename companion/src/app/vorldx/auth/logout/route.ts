import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { destroySession, EXEC_HINT_COOKIE, SESSION_COOKIE } from '@/server/auth/session';
import { getServerEnv } from '@/server/config/env';

export const dynamic = 'force-dynamic';

/** Sign out of the companion pages (a form POST from the header menu). */
export async function POST(req: Request) {
  const env = getServerEnv();
  const origin = req.headers.get('origin');
  if (origin && origin !== new URL(env.VX_PUBLIC_URL).origin)
    return new NextResponse(null, { status: 403 });
  const jar = await cookies();
  await destroySession(jar.get(SESSION_COOKIE)?.value);
  const res = NextResponse.redirect(`${env.VX_PUBLIC_URL.replace(/\/$/, '')}/`, 303);
  res.cookies.set(SESSION_COOKIE, '', { path: '/', maxAge: 0 });
  res.cookies.set(EXEC_HINT_COOKIE, '', { path: '/', maxAge: 0 });
  return res;
}
