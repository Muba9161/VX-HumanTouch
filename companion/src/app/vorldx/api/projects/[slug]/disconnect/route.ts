import { requireCaller } from '@/server/auth/guards';
import { readBody, respond, route } from '@/server/lib/http';
import { disconnectProject } from '@/server/projects/service';

export const dynamic = 'force-dynamic';

/** `vorldx disconnect`, the console's Disconnect, or vorldx-hub unlink-project (unlinked: true). */
export const POST = route(async (req, ctx: { params: Promise<{ slug: string }> }) => {
  const caller = await requireCaller(req);
  const body = await readBody(req);
  const unlinked = body.unlinked === true || body.unlinked === '1' || body.unlinked === 'true';
  return respond(req, await disconnectProject(caller, (await ctx.params).slug, unlinked));
});
