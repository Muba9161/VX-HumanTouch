import { requireCaller } from '@/server/auth/guards';
import { systemStatus } from '@/server/admin/system';
import { json, route } from '@/server/lib/http';

export const dynamic = 'force-dynamic';

/** Server health; ?fresh=1 asks the server again instead of using the last check. */
export const GET = route(async (req) => {
  const caller = await requireCaller(req);
  const fresh = new URL(req.url).searchParams.get('fresh') === '1';
  return json({ status: await systemStatus(caller, fresh) });
});
