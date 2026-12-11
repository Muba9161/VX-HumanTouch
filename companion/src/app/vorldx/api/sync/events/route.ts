import { requireMaintainer } from '@/server/auth/identity';
import { requireCaller } from '@/server/auth/guards';
import { json, readBody, respond, route, textResponse, wantsShell } from '@/server/lib/http';
import { str } from '@/server/lib/validation';
import {
  callerForProject,
  listSyncEvents,
  reportSyncEvent,
  syncEventLine,
} from '@/server/sync/service';

export const dynamic = 'force-dynamic';

/** The sync log: vorldx-hub logs sync, and the console. */
export const GET = route(async (req) => {
  requireMaintainer(await requireCaller(req));
  const params = new URL(req.url).searchParams;
  const events = await listSyncEvents({
    limit: Number(params.get('limit') ?? 50) || 50,
    project: params.get('project') || undefined,
  });
  if (wantsShell(req)) return textResponse(events.map((e) => syncEventLine(e)).join('\n'));
  return json({
    events: events.map((e) => ({
      project: e.projectSlug,
      direction: e.direction,
      status: e.status,
      detail: e.detail,
      pr_number: e.prNumber,
      pr_url: e.prUrl,
      via: e.via,
      actor: e.actor,
      created_at: e.createdAt.toISOString(),
    })),
  });
});

/** A sync run's outcome, from vorldx or the hub's sync engine. */
export const POST = route(async (req) => {
  const body = await readBody(req);
  const caller = await callerForProject(req, str(body.project));
  return respond(req, await reportSyncEvent(caller, body), 201);
});
