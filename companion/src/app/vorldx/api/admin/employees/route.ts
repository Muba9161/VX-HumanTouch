import { requireCaller } from '@/server/auth/guards';
import { addEmployee, listEmployees } from '@/server/admin/employees';
import { json, readBody, route } from '@/server/lib/http';

export const dynamic = 'force-dynamic';

export const GET = route(async (req) =>
  json({ employees: await listEmployees(await requireCaller(req)) }),
);

/** Add employee (the same as vorldx-hub add-user): answers with the temporary password to share. */
export const POST = route(async (req) => {
  const caller = await requireCaller(req);
  return json(await addEmployee(caller, await readBody(req)), 201);
});
