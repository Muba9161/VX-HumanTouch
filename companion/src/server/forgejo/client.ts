import { getServerEnv } from '@/server/config/env';
import {
  AppError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
  UpstreamError,
} from '@/server/lib/http';

/**
 * Forgejo's REST API over loopback. Every call names whose authority it uses:
 * the signed-in person (their OAuth token from the browser session, or the
 * token their CLI sent) or the sync bot (KNOWLEDGE_HUB_TOKEN). The companion
 * never holds an admin token; admin work goes through the host helper.
 */
export type ForgejoAuth = { kind: 'token' | 'bearer'; value: string };

export class ForgejoError extends Error {
  constructor(
    readonly status: number,
    readonly body: string,
    readonly path: string,
  ) {
    super(`Forgejo ${status} on ${path}`);
    this.name = 'ForgejoError';
  }

  /** The message Forgejo gave, if it sent one. */
  get detail(): string {
    try {
      const parsed = JSON.parse(this.body) as { message?: unknown };
      return typeof parsed.message === 'string' ? parsed.message : '';
    } catch {
      return '';
    }
  }
}

export function botAuth(): ForgejoAuth {
  return { kind: 'token', value: getServerEnv().KNOWLEDGE_HUB_TOKEN };
}

/** Encode each segment of a file path for a URL. */
export function encodePath(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/');
}

type Query = Record<string, string | number | boolean | undefined>;

export interface ForgejoRequest {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  query?: Query;
  body?: unknown;
  /** Path below the server root instead of /api/v1 (e.g. /login/oauth/access_token). */
  rootPath?: boolean;
  signal?: AbortSignal;
}

export async function forgejoFetch(
  auth: ForgejoAuth | null,
  path: string,
  req: ForgejoRequest = {},
): Promise<Response> {
  const base = getServerEnv().FORGEJO_INTERNAL_URL.replace(/\/$/, '');
  const url = new URL(`${base}${req.rootPath ? '' : '/api/v1'}${path}`);
  for (const [k, v] of Object.entries(req.query ?? {}))
    if (v !== undefined) url.searchParams.set(k, String(v));
  const headers: Record<string, string> = { accept: 'application/json' };
  if (auth) headers.authorization = `${auth.kind === 'bearer' ? 'Bearer' : 'token'} ${auth.value}`;
  let body: string | undefined;
  if (req.body !== undefined) {
    headers['content-type'] = 'application/json';
    body = JSON.stringify(req.body);
  }
  try {
    return await fetch(url, {
      method: req.method ?? 'GET',
      headers,
      body,
      cache: 'no-store',
      signal: req.signal ?? AbortSignal.timeout(30_000),
    });
  } catch (err) {
    console.error('[forgejo] unreachable:', err instanceof Error ? err.message : err);
    throw new UpstreamError('Forgejo is not answering. Try again in a minute.');
  }
}

export async function forgejoJson<T>(
  auth: ForgejoAuth | null,
  path: string,
  req: ForgejoRequest = {},
): Promise<T> {
  const res = await forgejoFetch(auth, path, req);
  const text = await res.text();
  if (!res.ok) throw new ForgejoError(res.status, text, path);
  return (text ? JSON.parse(text) : null) as T;
}

/** Like forgejoJson, but null on 404. */
export async function forgejoJsonOrNull<T>(
  auth: ForgejoAuth | null,
  path: string,
  req: ForgejoRequest = {},
): Promise<T | null> {
  try {
    return await forgejoJson<T>(auth, path, req);
  } catch (err) {
    if (err instanceof ForgejoError && err.status === 404) return null;
    throw err;
  }
}

/** Every page of a list endpoint (Forgejo pages with ?page=&limit=). */
export async function forgejoAll<T>(
  auth: ForgejoAuth | null,
  path: string,
  query: Query = {},
  max = 1000,
): Promise<T[]> {
  const out: T[] = [];
  for (let page = 1; out.length < max; page++) {
    const chunk = await forgejoJson<T[]>(auth, path, { query: { ...query, page, limit: 50 } });
    out.push(...chunk);
    if (chunk.length < 50) break;
  }
  return out;
}

/** Turn a Forgejo failure into the error the caller should see. */
export function asAppError(err: unknown, notFound = 'Not found in the hub.'): AppError | unknown {
  if (!(err instanceof ForgejoError)) return err;
  if (err.status === 401) return new UnauthorizedError('Your sign-in has expired. Sign in again.');
  if (err.status === 403)
    return new ForbiddenError(err.detail || 'You do not have access to that.');
  if (err.status === 404) return new NotFoundError(notFound);
  if (err.status === 409 || err.status === 422)
    return new AppError(409, 'CONFLICT', err.detail || 'Forgejo refused the change.');
  console.error('[forgejo]', err.message, err.body.slice(0, 300));
  return new UpstreamError();
}

/** Run a Forgejo call and rethrow failures as AppErrors. */
export async function viaForgejo<T>(fn: () => Promise<T>, notFound?: string): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    throw asAppError(err, notFound);
  }
}
