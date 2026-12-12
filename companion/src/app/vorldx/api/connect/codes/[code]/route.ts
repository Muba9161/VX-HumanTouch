import { requireCaller } from '@/server/auth/guards';
import { connectCodeStatus } from '@/server/connect/codes';
import { json, route } from '@/server/lib/http';

export const dynamic = 'force-dynamic';

/** The Connect page polls this until the project registers. */
export const GET = route(async (req, ctx: { params: Promise<{ code: string }> }) => {
  const caller = await requireCaller(req);
  const { code } = await ctx.params;
  return json(await connectCodeStatus(caller, code));
});
