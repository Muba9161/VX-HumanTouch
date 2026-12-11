import { requireCaller } from '@/server/auth/guards';
import { createConnectCode } from '@/server/connect/codes';
import { readBody, respond, route } from '@/server/lib/http';

export const dynamic = 'force-dynamic';

/** Make a one-time connect code (the Connect page, or vorldx-hub connect-code). */
export const POST = route(async (req) => {
  const caller = await requireCaller(req);
  const code = await createConnectCode(caller, await readBody(req));
  return respond(req, { ...code }, 201);
});
