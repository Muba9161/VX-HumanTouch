import { requireCaller } from '@/server/auth/guards';
import { restoreBackup } from '@/server/admin/system';
import { json, readBody, route } from '@/server/lib/http';

export const dynamic = 'force-dynamic';

/** Roll the whole portal back to a backup. The body carries the typed confirmation. */
export const POST = route(async (req) => {
  const caller = await requireCaller(req);
  return json(await restoreBackup(caller, await readBody(req)), 202);
});
