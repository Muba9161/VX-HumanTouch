import type { Metadata } from 'next';
import Link from 'next/link';
import { Dot } from '@/components/ui/badge';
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
  const h = selected ? health(selected) : null;

  return (
    <div className="grid min-h-full grid-cols-1 xl:grid-cols-[minmax(0,1fr)_400px]">
      <div className="flex min-w-0 flex-col gap-3.5 px-4 py-5 sm:p-6">
        <h1 className="vx-h1 text-[26px]">Connected projects</h1>
        {projects.length === 0 ? (
          <p className="vx-card m-0 p-5 text-[15px] text-muted">
            No project is connected yet. People connect theirs from{' '}
            <Link className="vx-link" href="/connect">
              Connect a project
            </Link>
            , or you can make someone a code with{' '}
            <code className="font-mono text-[13px]">vorldx-hub connect-code</code>.
          </p>
        ) : (
          <ul className="m-0 grid list-none grid-cols-1 content-start gap-2.5 p-0">
            {projects.map((p) => {
              const ph = health(p);
              const current = p.slug === selected?.slug;
              return (
                <li key={p.slug}>
                  <Link
                    href={`/admin/vorldx/projects?project=${p.slug}`}
                    aria-current={current ? 'true' : undefined}
                    className={`flex min-h-16 items-center gap-3 rounded-xl bg-raised px-3.5 py-2.5 text-text no-underline ${current ? 'border-2 border-primary' : 'border border-line hover:bg-hover'}`}
                  >
                    <Dot level={ph.level} />
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <b className="text-[15px]">{p.slug}</b>
                      <span className="truncate text-[13px] text-muted">{meta(p)}</span>
                    </span>
                    <span className={`text-[13px] font-semibold ${TEXT[ph.level]}`}>
                      {ph.label}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {selected && h ? (
        <aside
          className="flex min-w-0 flex-col gap-3.5 border-t border-line bg-raised p-[22px] xl:border-l xl:border-t-0"
          aria-labelledby="project-detail"
        >
          <div className="flex flex-col gap-1">
            <span className={`text-[13px] font-semibold ${TEXT[h.level]}`}>
              {h.label === 'Stopped' ? 'Sync stopped' : h.label}
            </span>
            <h2 id="project-detail" className="m-0 font-sans text-[22px] font-bold">
              {selected.slug}
            </h2>
            <span className="text-sm text-muted [overflow-wrap:anywhere]">
              {[
                whereItLives(selected.host, selected.repoUrl, selected.connectedBy),
                selected.connectedBy,
                selected.division,
              ]
                .filter(Boolean)
                .join(' · ')}{' '}
              · {humanSize(selected.bytes)}
            </span>
          </div>
          {selected.lastSyncStatus === 'failed' ? (
            <p className="vx-box-bad m-0">
              The last sync failed ({selected.lastSyncDetail || 'no detail'}). Changes in its
              shared-knowledge-hub/ are not reaching the hub
              {selected.lastOkSyncAt ? ` since ${ago(selected.lastOkSyncAt)}` : ''}.
            </p>
          ) : null}
          <div className="flex flex-col gap-2">
            <b className="text-sm">Recent sync log</b>
            {events.length === 0 ? (
              <p className="m-0 text-sm text-muted">No sync runs recorded yet.</p>
            ) : (
              <pre className="m-0 overflow-x-auto whitespace-pre-wrap rounded-[10px] bg-nav p-3 font-mono text-[12.5px] leading-relaxed text-on-dark-muted">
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
          <div className="grid grid-cols-2 gap-2">
            {/* One button that changes its label, so its confirmation survives the refresh. */}
            <ActionButton
              key={`pause-${selected.slug}`}
              url={`/vorldx/api/projects/${selected.slug}/pause`}
              body={{ paused: selected.status !== 'paused' }}
              label={selected.status === 'paused' ? 'Resume sync' : 'Pause sync'}
            />
            <ActionButton
              url={`/vorldx/api/projects/${selected.slug}/disconnect`}
              label="Disconnect"
              variant="danger"
              confirm={`Disconnect ${selected.slug}? Syncing stops and its tokens are revoked; projects/${selected.slug}/ stays in the hub.`}
            />
          </div>
          {selected.status !== 'paused' && selected.host !== 'folder' ? (
            <ActionButton
              url={`/vorldx/api/projects/${selected.slug}/resync`}
              label="Send hub files again"
            />
          ) : null}
          <span className="text-[13px] leading-normal text-muted">
            Disconnect keeps projects/{selected.slug}/ in the hub; it just stops new syncs.
          </span>
        </aside>
      ) : null}
    </div>
  );
}
