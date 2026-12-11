import { requireCaller } from '@/server/auth/guards';
import { readBody, respond, route } from '@/server/lib/http';
import { undoPull } from '@/server/versions/changes';

export const dynamic = 'force-dynamic';

/** Undo this change: a pull request that reverses a merged one. */
export const POST = route(async (req) => {
  const caller = await requireCaller(req);
  return respond(req, await undoPull(caller, await readBody(req)), 201);
});
