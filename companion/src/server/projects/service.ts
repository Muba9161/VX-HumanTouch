import { asc, eq, ne } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { projects } from '@/db/schema';
import { audit } from '@/server/audit';
import type { Caller } from '@/server/auth/identity';
import { requireExec } from '@/server/auth/identity';
import { getServerEnv, hubRepoFullName } from '@/server/config/env';
import { forgejoFetch, forgejoJson, viaForgejo } from '@/server/forgejo/client';
import { repoApi } from '@/server/forgejo/hub';
import type { ForgejoPull } from '@/server/forgejo/types';
import { markConnected, mayRegister } from '@/server/connect/codes';
import { runHelper, runHelperJson } from '@/server/host/helper';
import { ago, humanSize } from '@/server/lib/format';
import { ForbiddenError, NotFoundError, ValidationError } from '@/server/lib/http';
import { hostSchema, parseOrThrow, slugSchema, str } from '@/server/lib/validation';

/** Connected projects: registration, status, pause/resume, disconnect, resync. */

export type ProjectRow = typeof projects.$inferSelect;

export async function listProjects(
  options: { includeDisconnected?: boolean } = {},
): Promise<ProjectRow[]> {
  const db = getDb();
  const query = db.select().from(projects);
  return options.includeDisconnected
    ? query.orderBy(asc(projects.slug))
    : query.where(ne(projects.status, 'disconnected')).orderBy(asc(projects.slug));
}

export async function findProject(slug: string): Promise<ProjectRow | null> {
  const [row] = await getDb().select().from(projects).where(eq(projects.slug, slug)).limit(1);
  return row ?? null;
}

export async function getProject(slug: string): Promise<ProjectRow> {
  const parsed = slugSchema.safeParse(slug);
  const row = parsed.success ? await findProject(parsed.data) : null;
  if (!row)
    throw new NotFoundError(
      `${slug} is not connected to the hub. Connect it at ${getServerEnv().VX_PUBLIC_URL}/connect`,
    );
  return row;
}

/** The project as the API shows it (vorldx-hub list-projects, the console). */
export function projectJson(p: ProjectRow) {
  return {
    slug: p.slug,
    host: p.host,
    repo_url: p.repoUrl,
    division: p.division,
    connected_by: p.connectedBy,
    status: p.status,
    files: p.files,
    bytes: p.bytes,
    last_sync_at: p.lastSyncAt?.toISOString() ?? null,
    last_ok_sync_at: p.lastOkSyncAt?.toISOString() ?? null,
    last_sync_status: p.lastSyncStatus,
    last_sync_detail: p.lastSyncDetail,
    registration_pr_url: p.registrationPrUrl,
  };
}

/** What `vorldx status` prints (key=value lines). */
export function projectStatusLines(p: ProjectRow, viewer: string) {
  return {
    project: p.slug,
    viewer,
    status: p.status,
    host: p.host,
    division: p.division,
    connected_by: p.connectedBy,
    last_sync_at: p.lastSyncAt?.toISOString() ?? '',
    last_sync_ago: p.lastSyncAt ? ago(p.lastSyncAt) : '',
    last_sync_status: p.lastSyncStatus ?? '',
    files: p.files,
    size_human: humanSize(p.bytes),
  };
}

const registerSchema = z.object({
  host: hostSchema,
  repo_url: z.string().trim().max(300),
  division: z.union([slugSchema, z.literal('')]),
  secret: z.enum(['saved', 'manual', 'org', 'none']),
  scheduler: z.enum(['on', 'off']),
});

function checkRepoUrl(host: 'github' | 'forgejo' | 'folder', url: string): string {
  const base = getServerEnv().VX_PUBLIC_URL.replace(/\/$/, '');
  const clean = url.replace(/\.git$/, '').replace(/\/$/, '');
  if (host === 'folder') return '';
  const ok =
    host === 'github'
      ? /^https:\/\/github\.com\/[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/.test(clean)
      : clean.startsWith(`${base}/`) &&
        /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/.test(clean.slice(base.length + 1));
  if (!ok)
    throw new ValidationError('The repository address does not match where the project lives.', {
      repo_url: 'Unexpected repository URL.',
    });
  return clean;
}

interface LinkResult {
  slug: string;
  changed: boolean;
  pr_number: number | null;
  pr_url: string | null;
}

/** Step 10 of the connect script: add projects/<slug>/ and the repo map entry (as a hub PR). */
export async function registerProject(caller: Caller, slug: string, body: Record<string, unknown>) {
  const project = parseOrThrow(slugSchema, slug);
  const input = parseOrThrow(registerSchema, {
    host: str(body.host),
    repo_url: str(body.repo_url),
    division: str(body.division),
    secret: str(body.secret) || 'none',
    scheduler: str(body.scheduler) || 'off',
  });
  if (!(await mayRegister(caller, project))) {
    throw new ForbiddenError(
      `Use a connect code for ${project} first: ${getServerEnv().VX_PUBLIC_URL}/connect`,
    );
  }
  const repoUrl = checkRepoUrl(input.host, input.repo_url);
  const existing = await findProject(project);
  if (
    existing &&
    existing.status !== 'disconnected' &&
    existing.connectedBy !== caller.login &&
    !caller.isExec
  ) {
    throw new ForbiddenError(`${project} is already connected by ${existing.connectedBy}.`);
  }

  const link = await runHelperJson<LinkResult>({
    cmd: 'link-project',
    args: [project, repoUrl, input.host],
    opts: { by: caller.login, ...(input.division ? { division: input.division } : {}) },
    actor: caller.login,
  });

  const values = {
    host: input.host,
    repoUrl,
    division: input.division,
    connectedBy: caller.login,
    status: 'connected' as const,
    secretSetup: input.secret,
    scheduler: input.scheduler,
    registrationPrNumber: link.pr_number ?? existing?.registrationPrNumber ?? null,
    registrationPrUrl: link.pr_url ?? existing?.registrationPrUrl ?? null,
    disconnectedAt: null,
    updatedAt: new Date(),
  };
  await getDb()
    .insert(projects)
    .values({ slug: project, ...values })
    .onConflictDoUpdate({ target: projects.slug, set: values });
  await markConnected(caller.login, project);
  await audit(caller.login, 'project-registered', project, {
    host: input.host,
    pr: link.pr_number,
  });
  return {
    project,
    status: 'connected',
    pr_number: values.registrationPrNumber,
    pr_url: values.registrationPrUrl,
  };
}

function mayManage(caller: Caller, p: ProjectRow): boolean {
  return caller.isExec || caller.login.toLowerCase() === p.connectedBy.toLowerCase();
}

/** Stop syncing. The hub keeps projects/<slug>/. */
export async function disconnectProject(caller: Caller, slug: string, alreadyUnlinked: boolean) {
  const p = await getProject(slug);
  if (!mayManage(caller, p))
    throw new ForbiddenError(
      `Only ${p.connectedBy} or an Executive-Admin can disconnect ${p.slug}.`,
    );
  // vorldx-hub unlink-project has done the server side itself and only records it here.
  if (!(alreadyUnlinked && caller.isAdmin)) {
    await runHelper({ cmd: 'unlink-project', args: [p.slug], actor: caller.login });
  }
  await getDb()
    .update(projects)
    .set({ status: 'disconnected', disconnectedAt: new Date(), updatedAt: new Date() })
    .where(eq(projects.slug, p.slug));
  await audit(caller.login, 'project-disconnected', p.slug);
  return {
    project: p.slug,
    status: 'disconnected',
    message: `${p.slug} no longer syncs; projects/${p.slug}/ stays in the hub.`,
  };
}

export async function setPaused(caller: Caller, slug: string, paused: boolean) {
  requireExec(caller);
  const p = await getProject(slug);
  if (p.status === 'disconnected')
    throw new ValidationError(
      `${p.slug} is disconnected. Send a new connect code to bring it back.`,
    );
  const status = paused ? 'paused' : 'connected';
  await getDb()
    .update(projects)
    .set({ status, updatedAt: new Date() })
    .where(eq(projects.slug, p.slug));
  await audit(caller.login, paused ? 'project-paused' : 'project-resumed', p.slug);
  return {
    project: p.slug,
    status,
    message: paused ? `Sync for ${p.slug} is paused.` : `Sync for ${p.slug} is back on.`,
  };
}

const SYNC_WORKFLOW = 'sync-knowledge-to-code-repos.yml';

/** Send projects/<slug>/ to the project again (runs the hub's sync workflow for that one project). */
export async function resyncProject(caller: Caller, slug: string) {
  requireExec(caller);
  const p = await getProject(slug);
  if (p.status !== 'connected')
    throw new ValidationError(`${p.slug} is ${p.status}; resume it first.`);
  if (p.host === 'folder') {
    return {
      project: p.slug,
      message: `${p.slug} is a folder: it receives hub changes when its owner runs vorldx sync.`,
    };
  }
  const res = await forgejoFetch(
    caller.auth,
    `${repoApi()}/actions/workflows/${SYNC_WORKFLOW}/dispatches`,
    {
      method: 'POST',
      body: { ref: 'main', inputs: { project: p.slug } },
    },
  );
  if (!res.ok) {
    console.error('[resync] dispatch failed:', res.status, (await res.text()).slice(0, 300));
    throw new ValidationError(
      'The hub could not start the sync workflow. Check Runners in the admin console.',
    );
  }
  await audit(caller.login, 'project-resync', p.slug);
  return {
    project: p.slug,
    message: `Sync for ${p.slug} started; the result appears in the sync log in a minute or two.`,
  };
}

/**
 * Pull requests on a project's Forgejo repository updated since a day, for
 * `vorldx log` (GitHub projects use gh). Lines: state, #number, title, author.
 */
export async function projectPullsSince(
  caller: Caller,
  slug: string,
  since: string,
): Promise<string> {
  const p = await getProject(slug);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(since))
    throw new ValidationError('since must be a date like 2026-12-11.');
  if (p.host !== 'forgejo' || !p.repoUrl) return '';
  const repo = p.repoUrl.slice(getServerEnv().VX_PUBLIC_URL.replace(/\/$/, '').length + 1);
  if (repo === hubRepoFullName()) return '';
  const from = new Date(`${since}T00:00:00+05:30`).getTime();
  const pulls = await viaForgejo(() =>
    forgejoJson<ForgejoPull[]>(caller.auth, `${repoApi(repo)}/pulls`, {
      query: { state: 'all', sort: 'recentupdate', limit: 50 },
    }),
  );
  return pulls
    .filter((pr) => new Date(pr.updated_at).getTime() >= from)
    .map((pr) =>
      [
        pr.merged ? 'merged' : pr.state,
        `#${pr.number}`,
        pr.title.replace(/[\t\r\n]+/g, ' '),
        pr.user?.login ?? '',
      ].join('\t'),
    )
    .join('\n');
}
