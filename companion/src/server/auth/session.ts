import { eq, lt } from 'drizzle-orm';
import { getDb } from '@/db';
import { sessions } from '@/db/schema';
import { getServerEnv } from '@/server/config/env';
import { deriveKey, randomHex, seal, sha256Hex, unseal } from '@/server/lib/crypto';
import { refreshTokens, type OAuthTokens } from './oauth';
import type { ForgejoAuth } from '@/server/forgejo/client';

/**
 * Browser sessions. The cookie carries a random id; the database keeps its
 * SHA-256 and the sealed Forgejo tokens, so a database copy alone cannot sign
 * anyone in. Sessions last 12 hours; the access token is refreshed as needed.
 */

export const SESSION_COOKIE = 'vx_session';
/** Not a secret: only tells Forgejo's pages to show the admin link (the console checks again). */
export const EXEC_HINT_COOKIE = 'vx_exec';
export const SESSION_TTL_MS = 12 * 60 * 60_000;
const TOUCH_INTERVAL_MS = 5 * 60_000;
const REFRESH_MARGIN_MS = 60_000;

export interface SessionData {
  idHash: string;
  username: string;
  fullName: string;
  isExec: boolean;
  auth: ForgejoAuth;
  expiresAt: Date;
}

function tokenKey(): Buffer {
  return deriveKey(getServerEnv().SESSION_SECRET, 'session-tokens');
}

export function cookieSecure(): boolean {
  return getServerEnv().VX_PUBLIC_URL.startsWith('https://');
}

export async function createSession(
  tokens: OAuthTokens,
  user: { id: number; login: string; fullName: string; isAdmin: boolean; isExec: boolean },
): Promise<{ cookie: string; expiresAt: Date }> {
  const id = randomHex(32);
  const key = tokenKey();
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
  const db = getDb();
  await db.insert(sessions).values({
    idHash: sha256Hex(id),
    forgejoUserId: user.id,
    username: user.login,
    fullName: user.fullName,
    isAdmin: user.isAdmin,
    isExec: user.isExec,
    accessTokenSealed: seal(key, tokens.accessToken),
    refreshTokenSealed: tokens.refreshToken ? seal(key, tokens.refreshToken) : null,
    accessTokenExpiresAt: tokens.expiresAt,
    expiresAt,
  });
  // Housekeeping: expired sessions go when new ones are made.
  await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
  return { cookie: id, expiresAt };
}

const refreshing = new Map<string, Promise<string | null>>();

async function refreshAccessToken(
  idHash: string,
  refreshSealed: string | null,
): Promise<string | null> {
  const key = tokenKey();
  const refreshToken = refreshSealed ? unseal(key, refreshSealed) : null;
  if (!refreshToken) return null;
  try {
    const tokens = await refreshTokens(refreshToken);
    await getDb()
      .update(sessions)
      .set({
        accessTokenSealed: seal(key, tokens.accessToken),
        refreshTokenSealed: tokens.refreshToken ? seal(key, tokens.refreshToken) : refreshSealed,
        accessTokenExpiresAt: tokens.expiresAt,
      })
      .where(eq(sessions.idHash, idHash));
    return tokens.accessToken;
  } catch {
    return null;
  }
}

/** The session behind a cookie value, with a usable access token, or null. */
export async function readSession(cookie: string | undefined): Promise<SessionData | null> {
  if (!cookie || !/^[0-9a-f]{64}$/.test(cookie)) return null;
  const idHash = sha256Hex(cookie);
  const db = getDb();
  const [row] = await db.select().from(sessions).where(eq(sessions.idHash, idHash)).limit(1);
  if (!row) return null;
  const now = Date.now();
  if (row.expiresAt.getTime() <= now) {
    await db.delete(sessions).where(eq(sessions.idHash, idHash));
    return null;
  }

  let accessToken: string | null;
  if (row.accessTokenExpiresAt.getTime() - REFRESH_MARGIN_MS > now) {
    accessToken = unseal(tokenKey(), row.accessTokenSealed);
  } else {
    // Parallel requests share one refresh.
    let pending = refreshing.get(idHash);
    if (!pending) {
      pending = refreshAccessToken(idHash, row.refreshTokenSealed).finally(() =>
        refreshing.delete(idHash),
      );
      refreshing.set(idHash, pending);
    }
    accessToken = await pending;
  }
  if (!accessToken) {
    await db.delete(sessions).where(eq(sessions.idHash, idHash));
    return null;
  }

  if (now - row.lastSeenAt.getTime() > TOUCH_INTERVAL_MS) {
    await db
      .update(sessions)
      .set({ lastSeenAt: new Date(now) })
      .where(eq(sessions.idHash, idHash));
  }
  return {
    idHash,
    username: row.username,
    fullName: row.fullName,
    isExec: row.isExec,
    auth: { kind: 'bearer', value: accessToken },
    expiresAt: row.expiresAt,
  };
}

export async function destroySession(cookie: string | undefined): Promise<void> {
  if (!cookie || !/^[0-9a-f]{64}$/.test(cookie)) return;
  await getDb()
    .delete(sessions)
    .where(eq(sessions.idHash, sha256Hex(cookie)));
}
