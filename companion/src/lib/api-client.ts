/**
 * Browser-side calls to the companion API. Errors come back as
 * {"error":{"code","message","fieldErrors"}}; this turns them into ApiError.
 */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly fieldErrors: Record<string, string> = {},
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function parse<T>(res: Response): Promise<T> {
  const data = (await res.json().catch(() => null)) as
    (T & { error?: { message?: string; fieldErrors?: Record<string, string> } }) | null;
  if (!res.ok) {
    if (res.status === 401)
      throw new ApiError('Your sign-in has expired. Reload the page to sign in again.', 401);
    throw new ApiError(
      data?.error?.message ?? 'Something went wrong. Try again.',
      res.status,
      data?.error?.fieldErrors,
    );
  }
  return data as T;
}

export async function postJson<T>(url: string, body: unknown = {}): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify(body),
  });
  return parse<T>(res);
}

export async function postForm<T>(url: string, form: FormData): Promise<T> {
  return parse<T>(
    await fetch(url, { method: 'POST', headers: { accept: 'application/json' }, body: form }),
  );
}

export async function getJson<T>(url: string): Promise<T> {
  return parse<T>(await fetch(url, { headers: { accept: 'application/json' }, cache: 'no-store' }));
}
