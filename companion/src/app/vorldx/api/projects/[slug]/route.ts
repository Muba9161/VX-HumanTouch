import { requireCaller } from '@/server/auth/guards';
import { json, respond, route, wantsShell } from '@/server/lib/http';
import { getProject, projectJson, projectStatusLines } from '@/server/projects/service';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ slug: string }> };

/** One project: `vorldx status` reads the key=value form. */
export const GET = route(async (req, ctx: Ctx) => {
  const caller = await requireCaller(req);
  const project = await getProject((await ctx.params).slug);
  return wantsShell(req)
    ? respond(req, projectStatusLines(project, caller.login))
    : json(projectJson(project));
});
