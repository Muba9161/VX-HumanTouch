import { NextResponse } from 'next/server';

/**
 * Errors and responses for the companion's API.
 *
 * Two kinds of caller: browsers and vorldx-hub read JSON; the employee `vorldx`
 * command (bash, no jq) asks for `key=value` lines with `?format=shell` or
 * `Accept: text/plain`. Every handler answers in the format it was asked for,
 * errors included.
 */

export type FieldErrors = Record<string, string>;

export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fieldErrors?: FieldErrors;

  constructor(status: number, code: string, message: string, fieldErrors?: FieldErrors) {
    super(message);
    this.name = this.constructor.name;
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

export class ValidationError extends AppError {
  constructor(message = 'Invalid request input.', fieldErrors?: FieldErrors) {
    super(400, 'VALIDATION_ERROR', message, fieldErrors);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Sign in first.') {
    super(401, 'UNAUTHORIZED', message);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'You do not have permission to do this.') {
    super(403, 'FORBIDDEN', message);
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Not found.') {
    super(404, 'NOT_FOUND', message);
  }
}

export class ConflictError extends AppError {
  constructor(message = 'That conflicts with the current state.', fieldErrors?: FieldErrors) {
    super(409, 'CONFLICT', message, fieldErrors);
  }
}

export class GoneError extends AppError {
  constructor(message = 'This is no longer available.') {
    super(410, 'GONE', message);
  }
}

export class LockedError extends AppError {
  constructor(message = 'This is paused.') {
    super(423, 'LOCKED', message);
  }
}

export class RateLimitError extends AppError {
  constructor(message = 'Too many attempts. Wait a minute and try again.') {
    super(429, 'RATE_LIMITED', message);
  }
}

export class UpstreamError extends AppError {
  constructor(message = 'Forgejo did not answer as expected. Try again in a minute.') {
    super(502, 'UPSTREAM_ERROR', message);
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(message = 'This service is temporarily unavailable.') {
    super(503, 'SERVICE_UNAVAILABLE', message);
  }
}

type Scalar = string | number | boolean | null | undefined;

/** True when the caller wants `key=value` lines (the employee CLI). */
export function wantsShell(req: Request): boolean {
  const format = new URL(req.url).searchParams.get('format');
  if (format === 'shell' || format === 'text') return true;
  if (format === 'json') return false;
  const accept = req.headers.get('accept') ?? '';
  return accept.startsWith('text/plain');
}

/** One `key=value` per line; values never contain a line break. */
export function shellLines(record: Record<string, Scalar>): string {
  return Object.entries(record)
    .map(
      ([key, value]) =>
        `${key}=${value === null || value === undefined ? '' : String(value).replace(/[\r\n]+/g, ' ')}`,
    )
    .join('\n')
    .concat('\n');
}

export function textResponse(
  body: string,
  status = 200,
  contentType = 'text/plain; charset=utf-8',
): NextResponse {
  return new NextResponse(body, {
    status,
    headers: { 'content-type': contentType, 'cache-control': 'no-store' },
  });
}

/** Answer with JSON, or `key=value` lines for shell callers. */
export function respond(req: Request, data: Record<string, Scalar>, status = 200): NextResponse {
  if (wantsShell(req)) return textResponse(shellLines(data), status);
  return NextResponse.json(data, { status, headers: { 'cache-control': 'no-store' } });
}

export function json<T>(data: T, status = 200): NextResponse {
  return NextResponse.json(data, { status, headers: { 'cache-control': 'no-store' } });
}

export function handleApiError(req: Request, err: unknown): NextResponse {
  if (err instanceof AppError) {
    if (wantsShell(req))
      return textResponse(shellLines({ error: err.message, code: err.code }), err.status);
    return NextResponse.json(
      {
        error: {
          code: err.code,
          message: err.message,
          ...(err.fieldErrors ? { fieldErrors: err.fieldErrors } : {}),
        },
      },
      { status: err.status, headers: { 'cache-control': 'no-store' } },
    );
  }
  console.error(
    '[api] unhandled error:',
    err instanceof Error ? (err.stack ?? err.message) : 'unknown',
  );
  const message =
    'Something went wrong on the hub. Try again, and tell your administrator if it keeps happening.';
  if (wantsShell(req))
    return textResponse(shellLines({ error: message, code: 'INTERNAL_ERROR' }), 500);
  return NextResponse.json({ error: { code: 'INTERNAL_ERROR', message } }, { status: 500 });
}

/** Wrap a route handler so every thrown error becomes a proper response. */
export function route<C>(
  handler: (req: Request, ctx: C) => Promise<Response>,
): (req: Request, ctx: C) => Promise<Response> {
  return async (req, ctx) => {
    try {
      return await handler(req, ctx);
    } catch (err) {
      return handleApiError(req, err);
    }
  };
}

/**
 * The request body as a plain record: JSON (vorldx-hub, the web pages) or a
 * form (the employee CLI sends `curl --form-string`). Files are returned as File.
 */
export async function readBody(req: Request): Promise<Record<string, unknown>> {
  const type = req.headers.get('content-type') ?? '';
  if (type.includes('multipart/form-data') || type.includes('application/x-www-form-urlencoded')) {
    const form = await req.formData();
    const out: Record<string, unknown> = {};
    for (const [key, value] of form.entries()) out[key] = value;
    return out;
  }
  const raw = await req.text();
  if (!raw.trim()) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed))
      return parsed as Record<string, unknown>;
  } catch {
    // fall through
  }
  throw new ValidationError('The request body must be a JSON object or a form.');
}

export function clientIp(req: Request): string | null {
  const real = req.headers.get('x-real-ip')?.trim();
  if (real) return real.slice(0, 64);
  const forwarded = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded ? forwarded.slice(0, 64) : null;
}
