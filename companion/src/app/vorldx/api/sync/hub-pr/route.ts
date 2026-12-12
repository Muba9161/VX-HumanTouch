import { readBody, respond, route } from '@/server/lib/http';
import { str } from '@/server/lib/validation';
import { callerForProject, openSyncPull, syncPullFor } from '@/server/sync/service';

export const dynamic = 'force-dynamic';

/** The project's open sync PR (its branch is reused by the next `vorldx sync`). */
export const GET = route(async (req) => {
  const project = new URL(req.url).searchParams.get('project') ?? '';
  await callerForProject(req, project);
  return respond(req, await syncPullFor(project));
});

/** After `vorldx sync` pushed its branch: open or update the sync PR. */
export const POST = route(async (req) => {
  const body = await readBody(req);
  const caller = await callerForProject(req, str(body.project));
  return respond(req, await openSyncPull(caller, body), 201);
});
