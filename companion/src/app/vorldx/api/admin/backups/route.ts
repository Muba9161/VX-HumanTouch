import { requireCaller } from '@/server/auth/guards';
import { backupNow, listBackups } from '@/server/admin/system';
import { json, route } from '@/server/lib/http';

export const dynamic = 'force-dynamic';

export const GET = route(async (req) =>
  json({ backups: await listBackups(await requireCaller(req)) }),
);

/** Back up now. */
export const POST = route(async (req) => json(await backupNow(await requireCaller(req)), 202));
