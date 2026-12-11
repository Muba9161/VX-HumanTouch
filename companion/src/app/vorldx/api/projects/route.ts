import { requireCaller } from '@/server/auth/guards';
import { json, route } from '@/server/lib/http';
import { listProjects, projectJson } from '@/server/projects/service';

export const dynamic = 'force-dynamic';

/** Connected projects (vorldx-hub list-projects; ?all=1 includes disconnected ones). */
export const GET = route(async (req) => {
  await requireCaller(req);
  const all = new URL(req.url).searchParams.get('all') === '1';
  return json({ projects: (await listProjects({ includeDisconnected: all })).map(projectJson) });
});
