import { requireCaller } from '@/server/auth/guards';
import { readBody, respond, route } from '@/server/lib/http';
import { registerProject } from '@/server/projects/service';

export const dynamic = 'force-dynamic';

/** The connect script's last step: projects/<slug>/ and the repo map entry, as a hub PR. */
export const POST = route(async (req, ctx: { params: Promise<{ slug: string }> }) => {
  const caller = await requireCaller(req);
  const result = await registerProject(caller, (await ctx.params).slug, await readBody(req));
  return respond(req, result, 201);
});
