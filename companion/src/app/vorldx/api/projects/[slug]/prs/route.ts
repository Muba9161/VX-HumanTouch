import { requireCaller } from '@/server/auth/guards';
import { route, textResponse } from '@/server/lib/http';
import { projectPullsSince } from '@/server/projects/service';

export const dynamic = 'force-dynamic';

/** Pull requests on a Forgejo project since a day, for `vorldx log` (tab-separated lines). */
export const GET = route(async (req, ctx: { params: Promise<{ slug: string }> }) => {
  const caller = await requireCaller(req);
  const since = new URL(req.url).searchParams.get('since') ?? '';
  return textResponse(await projectPullsSince(caller, (await ctx.params).slug, since));
});
