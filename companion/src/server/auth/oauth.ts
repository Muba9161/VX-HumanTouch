import { createHash, randomBytes } from 'node:crypto';
import { getServerEnv } from '@/server/config/env';
import { deriveKey, seal, unseal } from '@/server/lib/crypto';
import { UnauthorizedError, UpstreamError } from '@/server/lib/http';

/**
 * Sign-in with Forgejo: OAuth2 authorization code + PKCE. The companion is a
 * confidential client registered by deploy/bootstrap.sh ("VorldX companion",
 * redirect <portal>/vorldx/auth/callback). People sign in once, on Forgejo's
 * own page; the companion never sees a password.
 */

export const OAUTH_COOKIE = 'vx_oauth';
const STATE_TTL_MS = 10 * 60_000;

export interface OAuthTokens {
  accessToken: string;
  refreshToken: string | null;
  expiresAt: Date;
}

interface PendingLogin {
  state: string;
  verifier: string;
  next: string;
  exp: number;
}

function stateKey(): Buffer {
  return deriveKey(getServerEnv().SESSION_SECRET, 'oauth-state');
}

export function redirectUri(): string {
  return `${getServerEnv().VX_PUBLIC_URL.replace(/\/$/, '')}/vorldx/auth/callback`;
}

/** Only same-site paths, never another host: "/connect", not "//evil" or "https://...". */
export function safeNext(next: string | null | undefined): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\'))
    return '/connect';
  return next.slice(0, 500);
}

/** The Forgejo authorize URL and the sealed cookie value that remembers this attempt. */
export function beginLogin(next: string | null): { url: string; cookie: string } {
  const env = getServerEnv();
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const pending: PendingLogin = {
    state: randomBytes(16).toString('base64url'),
    verifier,
    next: safeNext(next),
    exp: Date.now() + STATE_TTL_MS,
  };
  const url = new URL(`${env.VX_PUBLIC_URL.replace(/\/$/, '')}/login/oauth/authorize`);
  url.searchParams.set('client_id', env.OAUTH_CLIENT_ID);
  url.searchParams.set('redirect_uri', redirectUri());
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('state', pending.state);
  url.searchParams.set('code_challenge', challenge);
  url.searchParams.set('code_challenge_method', 'S256');
  return { url: url.toString(), cookie: seal(stateKey(), JSON.stringify(pending)) };
}

/** Check the callback's state against the cookie; returns the PKCE verifier and where to go next. */
export function checkCallback(
  cookie: string | undefined,
  state: string | null,
): { verifier: string; next: string } {
  const raw = cookie ? unseal(stateKey(), cookie) : null;
  if (!raw || !state)
    throw new UnauthorizedError('The sign-in took too long or came from another tab. Try again.');
  const pending = JSON.parse(raw) as PendingLogin;
  if (pending.state !== state || pending.exp < Date.now()) {
    throw new UnauthorizedError('The sign-in took too long or came from another tab. Try again.');
  }
  return { verifier: pending.verifier, next: pending.next };
}

async function tokenRequest(params: Record<string, string>): Promise<OAuthTokens> {
  const env = getServerEnv();
  let res: Response;
  try {
    res = await fetch(`${env.FORGEJO_INTERNAL_URL.replace(/\/$/, '')}/login/oauth/access_token`, {
      method: 'POST',
      // The standard OAuth2 form encoding.
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: new URLSearchParams({
        client_id: env.OAUTH_CLIENT_ID,
        client_secret: env.OAUTH_CLIENT_SECRET,
        ...params,
      }),
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new UpstreamError('Forgejo is not answering. Try signing in again in a minute.');
  }
  const body = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error_description?: string;
  };
  if (!res.ok || !body.access_token) {
    throw new UnauthorizedError(
      body.error_description || 'Forgejo did not accept the sign-in. Try again.',
    );
  }
  return {
    accessToken: body.access_token,
    refreshToken: body.refresh_token ?? null,
    expiresAt: new Date(Date.now() + Math.max(60, body.expires_in ?? 3600) * 1000),
  };
}

export function exchangeCode(code: string, verifier: string): Promise<OAuthTokens> {
  return tokenRequest({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri(),
    code_verifier: verifier,
  });
}

export function refreshTokens(refreshToken: string): Promise<OAuthTokens> {
  return tokenRequest({ grant_type: 'refresh_token', refresh_token: refreshToken });
}
