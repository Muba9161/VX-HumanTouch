import { requireCaller } from '@/server/auth/guards';
import { json, route, textResponse, wantsShell } from '@/server/lib/http';
import { fileHistory, historyText, parseFileRef } from '@/server/versions/history';

export const dynamic = 'force-dynamic';

/** Every saved version of a file: `vorldx history` (text) and the Versions page. */
export const GET = route(async (req) => {
  const caller = await requireCaller(req);
  const params = new URL(req.url).searchParams;
  const ref = parseFileRef({ repo: params.get('repo'), path: params.get('path') });
  const versions = await fileHistory(caller, ref.repo, ref.path);
  if (wantsShell(req)) return textResponse(historyText(versions));
  return json({
    repo: ref.repo,
    path: ref.path,
    versions: versions.map((v) => ({ ...v, date: v.date.toISOString() })),
  });
});
