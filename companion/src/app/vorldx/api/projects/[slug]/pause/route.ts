import { requireCaller } from '@/server/auth/guards';
import { readBody, respond, route } from '@/server/lib/http';
import { setPaused } from '@/server/projects/service';

export const dynamic = 'force-dynamic';

/** Pause sync ({"paused": true}) or resume it ({"paused": false}). Executive-Admins only. */
export const POST = route(async (req, ctx: { params: Promise<{ slug: string }> }) => {
  const caller = await requireCaller(req);
  const body = await readBody(req);
  const paused = !(body.paused === false || body.paused === 'false' || body.paused === '0');
  return respond(req, await setPaused(caller, (await ctx.params).slug, paused));
});
