import { requireMaintainer } from '@/server/auth/identity';
import { requireCaller } from '@/server/auth/guards';
import { digestText, logBoard } from '@/server/logs/board';
import { istDate } from '@/server/lib/format';
import { json, route, textResponse, ValidationError, wantsShell } from '@/server/lib/http';

export const dynamic = 'force-dynamic';

/** The day's (or week's) digest for leadership and maintainers: vorldx-hub daily-digest, the 19:05 mail. */
export const GET = route(async (req) => {
  requireMaintainer(await requireCaller(req));
  const params = new URL(req.url).searchParams;
  const period = params.get('period') === 'week' ? 'week' : 'day';
  const day = params.get('date') ?? istDate();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day))
    throw new ValidationError('date must look like 2026-12-11.');
  const board = await logBoard(period, day);
  return wantsShell(req) ? textResponse(digestText(board)) : json(board);
});
