import { getServerEnv } from '@/server/config/env';
import { hmacSha256Hex, safeEqualHex } from '@/server/lib/crypto';
import { json } from '@/server/lib/http';
import { handleHook } from '@/server/webhooks/labels';

export const dynamic = 'force-dynamic';

const MAX_BODY = 5 * 1024 * 1024;

/** Forgejo's organisation webhook (set up by deploy/bootstrap.sh), signed with WEBHOOK_SECRET. */
export async function POST(req: Request) {
  const body = await req.text();
  if (body.length > MAX_BODY)
    return json({ error: { code: 'TOO_LARGE', message: 'Payload too large.' } }, 413);
  const signature = (
    req.headers.get('x-forgejo-signature') ??
    req.headers.get('x-gitea-signature') ??
    ''
  ).trim();
  const expected = hmacSha256Hex(getServerEnv().WEBHOOK_SECRET, body);
  if (!signature || !safeEqualHex(signature, expected)) {
    return json({ error: { code: 'UNAUTHORIZED', message: 'Bad signature.' } }, 401);
  }
  const event = req.headers.get('x-forgejo-event') ?? req.headers.get('x-gitea-event') ?? '';
  try {
    return json({ ok: true, result: await handleHook(event, JSON.parse(body)) });
  } catch (err) {
    console.error('[webhook]', event, err instanceof Error ? err.message : err);
    // Forgejo retries nothing; the next event or push recomputes the labels anyway.
    return json({ ok: false }, 200);
  }
}
