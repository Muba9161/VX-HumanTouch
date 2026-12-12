import type { Metadata } from 'next';
import Link from 'next/link';
import { Dot } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/notice';
import { ActionButton } from '@/features/admin/action-button';
import { SendCode } from '@/features/admin/send-code';
import { whereItLives } from '@/features/projects/host-badge';
import { requirePageCaller } from '@/server/auth/guards';
import { ago, humanSize, plural } from '@/server/lib/format';
import { listProjects, type ProjectRow } from '@/server/projects/service';
import { listSyncEvents, syncEventLine } from '@/server/sync/service';

export const metadata: Metadata = { title: 'Connected projects' };
export const dynamic = 'force-dynamic';

const HOST_LABEL: Record<string, string> = {
  github: 'GitHub',
  forgejo: 'Forgejo',
  folder: 'Folder',
};

function health(p: ProjectRow): { level: 'ok' | 'warn' | 'bad'; label: string } {
  if (p.status === 'paused') return { level: 'warn', label: 'Paused' };
  if (p.lastSyncStatus === 'failed') return { level: 'bad', label: 'Stopped' };
  if (!p.lastSyncAt) return { level: 'warn', label: 'Not synced yet' };
  return { level: 'ok', label: 'Healthy' };
}

function meta(p: ProjectRow): string {
  const sync =
    p.lastSyncStatus === 'failed'
      ? `last ok ${ago(p.lastOkSyncAt)}`
      : p.lastSyncAt
        ? `synced ${ago(p.lastSyncAt)}`
        : 'never synced';
  return [HOST_LABEL[p.host], p.connectedBy, p.files ? plural(p.files, 'file') : null, sync]
    .filter(Boolean)
    .join(' · ');
}

const TEXT: Record<'ok' | 'warn' | 'bad', string> = {
  ok: 'text-ok',
  warn: 'text-warn',
  bad: 'text-bad',
};

export default async function AdminProjectsPage({
  searchParams,
}: {
  searchParams: Promise<{ project?: string }>;
}) {
  const caller = await requirePageCaller('/admin/vorldx/projects');
  if (!caller.isExec) return null;
  const { project } = await searchParams;
  const projects = await listProjects({ includeDisconnected: false });
  const selected =
    projects.find((p) => p.slug === project) ??
    projects.find((p) => p.lastSyncStatus === 'failed') ??
    projects[0];
  const events = selected ? await listSyncEvents({ project: selected.slug, limit: 8 }) : [];

  return (
    <div className="grid gap-4">
      <h1 className="text-2xl font-semibold">Connected projects</h1>
      {projects.length === 0 ? (
        <EmptyState title="No projects connected yet">
          People connect projects from{' '}
          <Link className="vx-link" href="/connect">
            Connect a project
          </Link>
          , or you can send someone a code with vorldx-hub connect-code.
        </EmptyState>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
          <ul className="grid grid-cols-1 content-start gap-2">
            {projects.map((p) => {
              const h = health(p);
              const current = p.slug === selected?.slug;
              return (
                <li key={p.slug}>
                  <Link
                    href={`/admin/vorldx/projects?project=${p.slug}`}
                    aria-current={current ? 'true' : undefined}
                    className={`flex min-h-16 items-center gap-3 rounded-xl bg-raised px-4 py-2.5 no-underline ${current ? 'border-2 border-primary' : 'border border-line hover:bg-hover'}`}
                  >
                    <Dot level={h.level} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold text-text">{p.slug}</span>
                      <span className="block truncate text-sm text-muted">{meta(p)}</span>
                    </span>
                    <span className={`text-[13px] font-semibold ${TEXT[h.level]}`}>{h.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>

          {selected ? (
            <section
              className="vx-card grid min-w-0 grid-cols-1 content-start gap-4 p-4 sm:p-5"
              aria-labelledby="project-detail"
            >
              <div>
                <p className={`text-sm font-semibold ${TEXT[health(selected).level]}`}>
                  {health(selected).label === 'Stopped' ? 'Sync stopped' : health(selected).label}
                </p>
                <h2 id="project-detail" className="text-xl font-semibold">
                  {selected.slug}
                </h2>
                <p className="text-sm text-muted">
                  {[
                    whereItLives(selected.host, selected.repoUrl, selected.connectedBy),
                    selected.connectedBy,
                    selected.division,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  {' · '}
                  {humanSize(selected.bytes)}
                </p>
              </div>
              {selected.lastSyncStatus === 'failed' ? (
                <p className="rounded-lg bg-bad-soft px-3 py-2 text-[15px]">
                  The last sync failed ({selected.lastSyncDetail || 'no detail'}). Changes in its
                  shared-knowledge-hub/ are not reaching the hub
                  {selected.lastOkSyncAt ? ` since ${ago(selected.lastOkSyncAt)}` : ''}.
                </p>
              ) : null}
              <div>
                <h3 className="mb-1 text-sm font-semibold">Recent sync log</h3>
                {events.length === 0 ? (
                  <p className="text-sm text-muted">No sync runs recorded yet.</p>
                ) : (
                  <pre className="overflow-x-auto rounded-lg bg-strong px-3 py-2 font-mono text-[13px] leading-6">
                    {events.map((e) => syncEventLine(e, false)).join('\n')}
                  </pre>
                )}
              </div>
              <SendCode
                forUser={selected.connectedBy}
                project={selected.slug}
                division={selected.division}
                host={selected.host}
              />
              <div className="flex flex-wrap items-start gap-2">
                {selected.status === 'paused' ? (
                  <ActionButton
                    url={`/vorldx/api/projects/${selected.slug}/pause`}
                    body={{ paused: false }}
                    label="Resume sync"
                  />
                ) : (
                  <>
                    <ActionButton
                      url={`/vorldx/api/projects/${selected.slug}/pause`}
                      body={{ paused: true }}
                      label="Pause sync"
                    />
                    {selected.host !== 'folder' ? (
                      <ActionButton
                        url={`/vorldx/api/projects/${selected.slug}/resync`}
                        label="Send hub files again"
                      />
                    ) : null}
                  </>
                )}
                <ActionButton
                  url={`/vorldx/api/projects/${selected.slug}/disconnect`}
                  label="Disconnect"
                  variant="danger"
                  confirm={`Disconnect ${selected.slug}? Syncing stops and its tokens are revoked; projects/${selected.slug}/ stays in the hub.`}
                />
              </div>
              <p className="text-sm text-muted">
                Disconnect keeps projects/{selected.slug}/ in the hub; it just stops new syncs.
              </p>
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}
