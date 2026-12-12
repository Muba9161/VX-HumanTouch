import { requireCaller } from '@/server/auth/guards';
import { respond, route } from '@/server/lib/http';

export const dynamic = 'force-dynamic';

/** Who this token or session belongs to (vorldx uses it for commit names). */
export const GET = route(async (req) => {
  const caller = await requireCaller(req);
  return respond(req, {
    user: caller.login,
    full_name: caller.fullName,
    is_exec: caller.isExec,
    is_maintainer: caller.isMaintainer,
  });
});
