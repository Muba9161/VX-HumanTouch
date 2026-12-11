import { requireCaller } from '@/server/auth/guards';
import { addDivision } from '@/server/admin/employees';
import { json, readBody, route } from '@/server/lib/http';

export const dynamic = 'force-dynamic';

/** New division: team, folder from the template and review rule (vorldx-hub add-division). */
export const POST = route(async (req) => {
  const caller = await requireCaller(req);
  return json(await addDivision(caller, await readBody(req)), 201);
});
