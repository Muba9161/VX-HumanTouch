import { requireCaller } from '@/server/auth/guards';
import { respond, route } from '@/server/lib/http';
import { resyncProject } from '@/server/projects/service';

export const dynamic = 'force-dynamic';

/** Send the hub's projects/<slug>/ to the project again (vorldx-hub resync). */
export const POST = route(async (req, ctx: { params: Promise<{ slug: string }> }) => {
  const caller = await requireCaller(req);
  return respond(req, await resyncProject(caller, (await ctx.params).slug));
});
