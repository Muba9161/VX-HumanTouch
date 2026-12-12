import { getServerEnv } from '@/server/config/env';
import { ForgejoError, forgejoJson, type ForgejoAuth } from '@/server/forgejo/client';
import type { ForgejoTeam, ForgejoUser } from '@/server/forgejo/types';
import { sha256Hex } from '@/server/lib/crypto';
import { ForbiddenError, UnauthorizedError } from '@/server/lib/http';

/** Who is calling, as Forgejo sees them, and with whose authority to act. */
export interface Caller {
  id: number;
  login: string;
  fullName: string;
  email: string;
  isAdmin: boolean;
  /** Site admin or member of Executive-Admins: the admin console. */
  isExec: boolean;
  /** Executive-Admins or Knowledge-Maintainers: digests and reviews. */
  isMaintainer: boolean;
  isBot: boolean;
  /** The person's Forgejo appearance setting, so both halves of the portal look the same. */
  theme: ThemePreference;
  auth: ForgejoAuth;
  via: 'session' | 'token';
}

type Identity = Omit<Caller, 'auth' | 'via'>;

/** Light unless the person chose otherwise in Forgejo (Settings → Appearance). */
export type ThemePreference = 'light' | 'dark' | 'system';

export function themeFromForgejo(theme: string | undefined): ThemePreference {
  if (theme === 'forgejo-dark') return 'dark';
  if (theme === 'forgejo-auto') return 'system';
  return 'light';
}

/** The theme from Forgejo's settings for the person; light when it cannot be read. */
async function userTheme(auth: ForgejoAuth): Promise<ThemePreference> {
  try {
    const settings = await forgejoJson<{ theme?: string }>(auth, '/user/settings');
    return themeFromForgejo(settings?.theme);
  } catch {
    return 'light';
  }
}

const TTL_MS = 60_000;
const MAX_ENTRIES = 500;
const cache = new Map<string, { expires: number; identity: Identity }>();

/**
 * Ask Forgejo who owns this token, and which teams they are in. Results are
 * kept for a minute, so a removed token or team membership stops working
 * within a minute without asking Forgejo on every request.
 */
export async function identify(auth: ForgejoAuth): Promise<Identity> {
  const key = sha256Hex(`${auth.kind}:${auth.value}`);
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.identity;

  let user: ForgejoUser;
  try {
    user = await forgejoJson<ForgejoUser>(auth, '/user');
  } catch (err) {
    if (err instanceof ForgejoError && (err.status === 401 || err.status === 403)) {
      throw new UnauthorizedError(
        'This sign-in is no longer valid. Sign in again, or ask for a new connect code.',
      );
    }
    throw err;
  }
  if (user.prohibit_login) throw new ForbiddenError('This account is disabled.');

  const env = getServerEnv();
  const themePromise = userTheme(auth);
  let teams: ForgejoTeam[] = [];
  try {
    teams = await forgejoJson<ForgejoTeam[]>(auth, '/user/teams', { query: { limit: 50 } });
  } catch (err) {
    // A token without read:organization cannot list teams: treat as no teams.
    if (!(err instanceof ForgejoError) || (err.status !== 403 && err.status !== 401)) throw err;
  }
  const inTeam = (name: string) =>
    teams.some(
      (t) =>
        t.name === name &&
        (t.organization?.username ?? env.VX_ORG).toLowerCase() === env.VX_ORG.toLowerCase(),
    );

  const isExec = user.is_admin || inTeam('Executive-Admins');
  const identity: Identity = {
    id: user.id,
    login: user.login,
    fullName: user.full_name || user.login,
    email: user.email,
    isAdmin: user.is_admin,
    isExec,
    isMaintainer: isExec || inTeam('Knowledge-Maintainers'),
    isBot: user.login.toLowerCase() === env.VX_BOT_USER.toLowerCase(),
    theme: await themePromise,
  };
  if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value as string);
  cache.set(key, { expires: Date.now() + TTL_MS, identity });
  return identity;
}

export function forgetIdentity(auth: ForgejoAuth): void {
  cache.delete(sha256Hex(`${auth.kind}:${auth.value}`));
}

export function requireExec(caller: Caller): Caller {
  if (!caller.isExec) throw new ForbiddenError('Only Executive-Admins can do this.');
  return caller;
}

export function requireMaintainer(caller: Caller): Caller {
  if (!caller.isMaintainer)
    throw new ForbiddenError('Only Knowledge-Maintainers and Executive-Admins can see this.');
  return caller;
}
