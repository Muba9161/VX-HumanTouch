import { requireCaller } from '@/server/auth/guards';
import { importEmployees } from '@/server/admin/employees';
import { json, readBody, route, ValidationError } from '@/server/lib/http';

export const dynamic = 'force-dynamic';

const MAX_CSV_BYTES = 256 * 1024;

/** Import CSV: username,email,division[,full name] per line. */
export const POST = route(async (req) => {
  const caller = await requireCaller(req);
  const body = await readBody(req);
  const file = body.file;
  const csv =
    file instanceof File
      ? file.size <= MAX_CSV_BYTES
        ? await file.text()
        : null
      : typeof body.csv === 'string'
        ? body.csv
        : '';
  if (csv === null) throw new ValidationError('That file is too large (256 KB at most).');
  return json({ rows: await importEmployees(caller, csv) });
});
