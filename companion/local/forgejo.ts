import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/**
 * The local development Forgejo (compose.yaml): names, the saved state of the
 * accounts and tokens the setup made, its REST API and its admin command line
 * (through `docker exec`). Mirrors deploy/lib/common.sh and deploy/bootstrap.sh.
 */

export const LOCAL = {
  container: 'vorldx-human-touch-dev-forgejo',
  compose: path.resolve(__dirname, 'compose.yaml'),
  forgejoUrl: 'http://127.0.0.1:3000',
  org: 'VorldX',
  hubRepo: 'vorldx-knowledge-hub',
  vaultRepo: 'executive-vault',
  templateRepo: 'project-starter-template',
  admin: { user: 'doc', email: 'admin@vorldx.com' },
  bot: { user: 'vorldx-sync-bot', email: 'vorldx-sync-bot@noreply.localhost' },
  /** The scopes of everyday tokens: the bot's and the employee CLI's (deploy/lib/common.sh). */
  workScopes: 'write:repository,write:issue,read:user,read:organization',
  repoDir: path.resolve(__dirname, '../..'),
  stateFile: path.resolve(__dirname, '.state.json'),
  envFile: path.resolve(__dirname, '../.env.local'),
  helperSocket:
    process.platform === 'win32'
      ? '\\\\.\\pipe\\vorldx-local-helper'
      : '/tmp/vorldx-local-helper.sock',
};

/** What the setup made, kept between runs (git-ignored; the local admin's password is in here). */
export interface LocalState {
  /** The address people open, from the last --url (e.g. a VS Code dev tunnel). */
  publicUrl?: string;
  adminPassword?: string;
  adminToken?: string;
  botToken?: string;
  oauthClientId?: string;
  oauthClientSecret?: string;
}

export function loadState(): LocalState {
  return existsSync(LOCAL.stateFile)
    ? (JSON.parse(readFileSync(LOCAL.stateFile, 'utf8')) as LocalState)
    : {};
}

export function saveState(state: LocalState): void {
  writeFileSync(LOCAL.stateFile, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 });
}

/** A password Forgejo accepts (12+ characters with lower, upper and digit). */
export function newPassword(prefix = ''): string {
  for (;;) {
    const p = randomBytes(18)
      .toString('base64')
      .replace(/[^A-HJ-NP-Za-km-z2-9]/g, '')
      .slice(0, 16);
    if (/[a-z]/.test(p) && /[A-Z]/.test(p) && /[2-9]/.test(p) && p.length === 16)
      return `${prefix}${p}`;
  }
}

export function run(file: string, args: string[], env?: NodeJS.ProcessEnv): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      file,
      args,
      { env: env ?? process.env, maxBuffer: 16 * 1024 * 1024 },
      (err, stdout, stderr) => {
        if (err)
          reject(
            new Error(
              `${file} ${args[0]} failed: ${(stderr || err.message).trim().split('\n').at(-1)}`,
            ),
          );
        else resolve(stdout);
      },
    );
  });
}

/** Forgejo's admin command line inside the container, as the git user. */
export function forgejoCli(args: string[]): Promise<string> {
  return run('docker', ['exec', '-u', 'git', LOCAL.container, 'forgejo', ...args]);
}

/** Mint a token for USER (deploy/lib/common.sh vx_mint_token). */
export async function mintToken(user: string, name: string, scopes: string): Promise<string> {
  const out = await forgejoCli([
    'admin',
    'user',
    'generate-access-token',
    '--username',
    user,
    '--token-name',
    `${name}-${new Date().toISOString().replace(/\D/g, '').slice(0, 14)}`,
    '--scopes',
    scopes,
    '--raw',
  ]);
  const token = out.trim().split('\n').at(-1) ?? '';
  if (!/^[0-9a-f]{40}$/.test(token)) throw new Error(`Forgejo did not return a token for ${user}.`);
  return token;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: string,
    readonly target: string,
  ) {
    super(`Forgejo ${status} on ${target}: ${body.slice(0, 200)}`);
  }
}

/** Forgejo's REST API with a token; returns the parsed body (null for empty), throws on errors. */
export async function api<T = unknown>(
  token: string,
  method: string,
  target: string,
  body?: unknown,
): Promise<T> {
  const res = await fetch(`${LOCAL.forgejoUrl}/api/v1${target}`, {
    method,
    headers: {
      authorization: `token ${token}`,
      accept: 'application/json',
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new ApiError(res.status, text, `${method} ${target}`);
  return (text ? JSON.parse(text) : null) as T;
}

/** Like api(), but null when Forgejo answers 404. */
export async function apiOrNull<T = unknown>(
  token: string,
  method: string,
  target: string,
  body?: unknown,
): Promise<T | null> {
  try {
    return await api<T>(token, method, target, body);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}

/** Every page of a list endpoint. */
export async function apiAll<T>(token: string, target: string): Promise<T[]> {
  const out: T[] = [];
  for (let page = 1; ; page++) {
    const sep = target.includes('?') ? '&' : '?';
    const chunk = await api<T[]>(token, 'GET', `${target}${sep}page=${page}&limit=50`);
    out.push(...chunk);
    if (chunk.length < 50) return out;
  }
}

export async function tokenWorks(token: string | undefined): Promise<boolean> {
  if (!token) return false;
  try {
    await api(token, 'GET', '/user');
    return true;
  } catch {
    return false;
  }
}

export interface Team {
  id: number;
  name: string;
  description: string;
}

export async function teamByName(token: string, name: string): Promise<Team | null> {
  const teams = await apiAll<Team>(token, `/orgs/${LOCAL.org}/teams`);
  return teams.find((t) => t.name === name) ?? null;
}
