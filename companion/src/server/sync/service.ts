import { and, desc, eq, gt } from 'drizzle-orm';
import { z } from 'zod';
import { getDb } from '@/db';
import { projects, syncEvents } from '@/db/schema';
import { requireCaller } from '@/server/auth/guards';
import type { Caller } from '@/server/auth/identity';
import { botAuth, viaForgejo } from '@/server/forgejo/client';
import { branchExists, openPull, openPulls, setStateLabel } from '@/server/forgejo/hub';
import { istTime, shortDay } from '@/server/lib/format';
import { LockedError, UnauthorizedError, ValidationError } from '@/server/lib/http';
import { parseOrThrow, slugSchema, str } from '@/server/lib/validation';
import { getProject, type ProjectRow } from '@/server/projects/service';

/**
 * The sync log, and the project -> hub pull requests. Every run in either
 * direction is recorded, so the admin console can say when a project stopped
 * syncing and why.
 */

export type SyncDirection = (typeof syncEvents.$inferInsert)['direction'];
export type SyncStatus = (typeof syncEvents.$inferInsert)['status'];

export interface SyncEventInput {
  project: string;
  direction: SyncDirection;
  status: SyncStatus;
  detail?: string;
  prNumber?: number | null;
  prUrl?: string | null;
  via?: string;
  actor?: string;
  filesTotal?: number | null;
  bytesTotal?: number | null;
}

export async function recordSyncEvent(e: SyncEventInput): Promise<void> {
  const db = getDb();
  const now = new Date();
  await db.insert(syncEvents).values({
    projectSlug: e.project,
    direction: e.direction,
    status: e.status,
    detail: (e.detail ?? '').slice(0, 500),
    prNumber: e.prNumber ?? null,
    prUrl: e.prUrl ?? null,
    via: (e.via ?? 'cli').slice(0, 20),
    actor: e.actor ?? '',
  });
  if (e.direction === 'log') return;
  const healthy = e.status === 'ok' || e.status === 'unchanged';
  await db
    .update(projects)
    .set({
      lastSyncAt: now,
      lastSyncStatus: e.status,
      lastSyncDetail: (e.detail ?? '').slice(0, 500),
      ...(healthy ? { lastOkSyncAt: now } : {}),
      ...(e.filesTotal != null ? { files: e.filesTotal } : {}),
      ...(e.bytesTotal != null ? { bytes: e.bytesTotal } : {}),
      updatedAt: now,
    })
    .where(eq(projects.slug, e.project));
}

/**
 * A project's token was refused (expired or revoked). Recorded once per ten
 * minutes, so the console shows "401 token expired" like the canvas.
 */
export async function recordAuthFailure(project: string): Promise<void> {
  const parsed = slugSchema.safeParse(project);
  if (!parsed.success) return;
  const db = getDb();
  const [known] = await db
    .select({ slug: projects.slug })
    .from(projects)
    .where(eq(projects.slug, parsed.data))
    .limit(1);
  if (!known) return;
  const [recent] = await db
    .select({ id: syncEvents.id })
    .from(syncEvents)
    .where(
      and(
        eq(syncEvents.projectSlug, parsed.data),
        eq(syncEvents.status, 'failed'),
        eq(syncEvents.detail, '401 token expired'),
        gt(syncEvents.createdAt, new Date(Date.now() - 10 * 60_000)),
      ),
    )
    .limit(1);
  if (recent) return;
  await recordSyncEvent({
    project: parsed.data,
    direction: 'project-to-hub',
    status: 'failed',
    detail: '401 token expired',
    via: '?',
  });
}

function assertSyncing(p: ProjectRow): void {
  if (p.status === 'paused') throw new LockedError(`Sync for ${p.slug} is paused by an admin.`);
  if (p.status === 'disconnected')
    throw new LockedError(
      `${p.slug} was disconnected from the hub. Reconnect it from Connect a project.`,
    );
}

function syncBranchPattern(slug: string): RegExp {
  return new RegExp(`^sync/${slug}-\\d{8}-\\d{4}$`);
}

/** The project's open sync pull request in the hub, if any (its branch is reused). */
export async function findOpenSyncPull(slug: string) {
  const pattern = syncBranchPattern(slug);
  const pulls = await viaForgejo(() => openPulls(botAuth()));
  const pr = pulls.filter((p) => pattern.test(p.head.ref)).sort((a, b) => b.number - a.number)[0];
  return pr ? { branch: pr.head.ref, pr_number: pr.number, pr_url: pr.html_url } : null;
}

export async function syncPullFor(slug: string) {
  const p = await getProject(slug);
  assertSyncing(p);
  return (await findOpenSyncPull(p.slug)) ?? { branch: '', pr_number: null, pr_url: null };
}

const openSchema = z.object({
  project: slugSchema,
  branch: z.string().trim().max(120),
  files: z.coerce.number().int().min(0).max(1_000_000),
  via: z.enum(['cli', 'ci']),
  files_total: z.coerce.number().int().min(0).optional(),
  kb_total: z.coerce.number().int().min(0).optional(),
});

/** After `vorldx sync` pushed its branch: open (or reuse) the sync PR as the bot and label it Sync. */
export async function openSyncPull(caller: Caller, body: Record<string, unknown>) {
  const input = parseOrThrow(openSchema, {
    project: str(body.project),
    branch: str(body.branch),
    files: str(body.files) || '0',
    via: str(body.via) || 'cli',
    files_total: str(body.files_total) || undefined,
    kb_total: str(body.kb_total) || undefined,
  });
  const p = await getProject(input.project);
  assertSyncing(p);
  if (!syncBranchPattern(p.slug).test(input.branch)) {
    throw new ValidationError(`The branch must look like sync/${p.slug}-YYYYmmdd-HHMM.`);
  }
  if (!(await viaForgejo(() => branchExists(input.branch))))
    throw new ValidationError(`Branch ${input.branch} is not in the hub.`);

  const who = caller.isBot
    ? `the ${p.host === 'github' ? 'GitHub' : 'Forgejo'} workflow`
    : `@${caller.login}`;
  const pr = await viaForgejo(() =>
    openPull(botAuth(), {
      head: input.branch,
      title: `docs(sync): sync knowledge from ${p.slug}`,
      body: [
        `Files from **${p.slug}**'s \`shared-knowledge-hub/\`, sent by ${who}.`,
        '',
        `Only \`projects/${p.slug}/\` changes here; no source code leaves the project.`,
        'When it is merged, the hub and the project hold the same files.',
      ].join('\n'),
    }),
  );
  await setStateLabel(pr.number, 'Sync').catch((err) =>
    console.error('[sync] label not set:', err),
  );
  await recordSyncEvent({
    project: p.slug,
    direction: 'project-to-hub',
    status: 'ok',
    detail: `${input.files} changed file(s) · PR #${pr.number}`,
    prNumber: pr.number,
    prUrl: pr.html_url,
    via: input.via,
    actor: caller.login,
    filesTotal: input.files_total ?? null,
    bytesTotal: input.kb_total != null ? input.kb_total * 1024 : null,
  });
  return { project: p.slug, branch: input.branch, pr_number: pr.number, pr_url: pr.html_url };
}

const eventSchema = z.object({
  project: slugSchema,
  direction: z.enum(['project-to-hub', 'hub-to-project']),
  status: z.enum(['ok', 'unchanged', 'failed', 'skipped']),
  detail: z.string().max(500).default(''),
  pr_url: z.union([z.url().max(300), z.literal('')]).default(''),
  hub_commit: z.string().max(64).default(''),
  via: z.enum(['cli', 'ci']).default('cli'),
  files_total: z.coerce.number().int().min(0).optional(),
  kb_total: z.coerce.number().int().min(0).optional(),
});

/** A sync run reported by vorldx (no changes, failures) or by the hub's sync engine. */
export async function reportSyncEvent(caller: Caller, body: Record<string, unknown>) {
  const input = parseOrThrow(eventSchema, {
    project: str(body.project),
    direction: str(body.direction),
    status: str(body.status),
    detail: str(body.detail),
    pr_url: str(body.pr_url),
    hub_commit: str(body.hub_commit),
    via: str(body.via) || 'cli',
    files_total: str(body.files_total) || undefined,
    kb_total: str(body.kb_total) || undefined,
  });
  await getProject(input.project);
  const prNumber = /\/pulls\/(\d+)$/.exec(input.pr_url)?.[1];
  const detail = [input.detail, input.hub_commit && `hub ${input.hub_commit.slice(0, 10)}`]
    .filter(Boolean)
    .join(' · ');
  await recordSyncEvent({
    project: input.project,
    direction: input.direction,
    status: input.status,
    detail,
    prNumber: prNumber ? Number(prNumber) : null,
    prUrl: input.pr_url || null,
    via: input.via,
    actor: caller.login,
    filesTotal: input.files_total ?? null,
    bytesTotal: input.kb_total != null ? input.kb_total * 1024 : null,
  });
  return { recorded: true };
}

export type SyncEventRow = typeof syncEvents.$inferSelect;

export async function listSyncEvents(
  options: { limit?: number; project?: string } = {},
): Promise<SyncEventRow[]> {
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 500);
  const db = getDb();
  const base = db.select().from(syncEvents);
  const filtered = options.project ? base.where(eq(syncEvents.projectSlug, options.project)) : base;
  return filtered.orderBy(desc(syncEvents.createdAt)).limit(limit);
}

const DIRECTION_LABEL: Record<SyncDirection, string> = {
  'project-to-hub': 'push',
  'hub-to-project': 'pull',
  log: 'log',
};

/** "11 Dec 10:42  push  ok · PR #52 opened" (canvas: Recent sync log). */
export function syncEventLine(e: SyncEventRow, withProject = true): string {
  const when = `${shortDay(e.createdAt)} ${istTime(e.createdAt)}`;
  const what = [e.status, e.detail].filter(Boolean).join(' · ');
  return [when, withProject ? e.projectSlug : null, DIRECTION_LABEL[e.direction], what]
    .filter(Boolean)
    .join('  ');
}

/**
 * The caller for a project's sync or log request. A refused token is noted in
 * the project's sync log first, so the console can say why syncing stopped.
 */
export async function callerForProject(req: Request, project: string): Promise<Caller> {
  try {
    return await requireCaller(req);
  } catch (err) {
    if (err instanceof UnauthorizedError && req.headers.get('authorization')) {
      await recordAuthFailure(project).catch(() => undefined);
    }
    throw err;
  }
}
