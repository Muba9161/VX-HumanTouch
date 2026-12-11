import { requireCaller } from '@/server/auth/guards';
import { employeeAction } from '@/server/admin/employees';
import { json, readBody, route } from '@/server/lib/http';

export const dynamic = 'force-dynamic';

/** Reset password, move division, make maintainer or disable. */
export const POST = route(async (req) => {
  const caller = await requireCaller(req);
  return json(await employeeAction(caller, await readBody(req)));
});
