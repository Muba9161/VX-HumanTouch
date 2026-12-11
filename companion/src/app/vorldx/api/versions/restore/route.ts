import { requireCaller } from '@/server/auth/guards';
import { readBody, respond, route } from '@/server/lib/http';
import { restoreFile } from '@/server/versions/changes';

export const dynamic = 'force-dynamic';

/** Restore this version: a restore/<user>-<date>-<file> branch and a pull request. */
export const POST = route(async (req) => {
  const caller = await requireCaller(req);
  return respond(req, await restoreFile(caller, await readBody(req)), 201);
});
