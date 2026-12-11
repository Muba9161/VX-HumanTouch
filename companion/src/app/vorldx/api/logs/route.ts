import { deliverLog } from '@/server/logs/service';
import { readBody, respond, route } from '@/server/lib/http';
import { str } from '@/server/lib/validation';
import { callerForProject } from '@/server/sync/service';

export const dynamic = 'force-dynamic';

/** A daily report or weekly summary from `vorldx log`; answers delivered=1 when the hub's copy changed. */
export const POST = route(async (req) => {
  const body = await readBody(req);
  const caller = await callerForProject(req, str(body.project));
  return respond(req, await deliverLog(caller, body));
});
