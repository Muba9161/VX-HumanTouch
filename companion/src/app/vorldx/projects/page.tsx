import type { Metadata } from 'next';
import Link from 'next/link';
import { Page } from '@/components/layout/page';
import { HostBadge, whereItLives } from '@/features/projects/host-badge';
import { requirePageCaller } from '@/server/auth/guards';
import { getServerEnv, hubRepoFullName } from '@/server/config/env';
import { ago, humanSize } from '@/server/lib/format';
import { listProjects } from '@/server/projects/service';

export const metadata: Metadata = { title: 'Connected projects' };
export const dynamic = 'force-dynamic';

const COLUMNS = 'md:grid-cols-[minmax(0,1.3fr)_minmax(0,1.2fr)_minmax(0,1fr)_90px_minmax(0,1fr)]';

/** Canvas: Connected projects in the hub. */
export default async function ProjectsPage() {
  const caller = await requirePageCaller('/vorldx/projects');
  const projects = (await listProjects()).filter((p) => p.status !== 'pending');
  const env = getServerEnv();
  const hub = hubRepoFullName(env);
  return (
    <Page caller={caller} current="projects">
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_330px]">
        <div className="flex min-w-0 flex-col gap-3.5">
          <nav aria-label="Breadcrumb" className="text-[15px] text-muted">
            <Link href={`/${env.VX_ORG}`} className="text-muted no-underline hover:underline">
              {env.VX_ORG}
            </Link>{' '}
            /{' '}
            <Link href={`/${hub}`} className="text-muted no-underline hover:underline">
              {env.VX_HUB_REPO}
            </Link>{' '}
            /{' '}
            <Link
              href={`/${hub}/src/branch/main/projects`}
              className="font-bold text-text no-underline hover:underline"
            >
              projects
            </Link>
          </nav>
          <h1 className="vx-h1">
            {projects.length} connected {projects.length === 1 ? 'project' : 'projects'}
          </h1>
          <div className="vx-table">
            <div
              className={`vx-table-head hidden h-[42px] items-center gap-3 px-4 md:grid ${COLUMNS}`}
              aria-hidden
            >
              <span>Folder in hub</span>
              <span>Where the project lives</span>
              <span>Connected by</span>
              <span>Files</span>
              <span>Last sync</span>
            </div>
            {projects.length === 0 ? (
              <p className="m-0 px-4 py-6 text-[15px] text-muted">
                No project is connected yet. Connect the one you work on: it takes two steps and
                never sends source code to the hub.
              </p>
            ) : (
              <ul className="m-0 list-none p-0">
                {projects.map((p) => {
                  const failing = p.lastSyncStatus === 'failed';
                  const paused = p.status === 'paused';
                  return (
                    <li
                      key={p.slug}
                      className={`vx-row grid min-h-[58px] items-center gap-1 px-4 py-2 text-sm md:gap-3 ${COLUMNS}`}
                    >
                      <Link
                        href={`/${hub}/src/branch/main/projects/${p.slug}`}
                        className="flex items-center gap-2 font-semibold text-text no-underline hover:underline"
                      >
                        <span
                          aria-hidden
                          className="h-[11px] w-3.5 flex-none rounded-sm bg-[var(--vx-primary-light-3)]"
                        />
                        {p.slug}
                      </Link>
                      <span className="flex min-w-0 flex-col gap-0.5">
                        <HostBadge host={p.host} />
                        <span className="text-[13px] text-muted [overflow-wrap:anywhere]">
                          {whereItLives(p.host, p.repoUrl, p.connectedBy)}
                        </span>
                      </span>
                      <span className="text-muted">
                        <span className="md:hidden">Connected by </span>
                        {p.connectedBy}
                        {p.division ? ` · ${p.division}` : ''}
                      </span>
                      <span className="text-muted">
                        <span className="md:hidden">Files </span>
                        {p.files} · {humanSize(p.bytes)}
                      </span>
                      <span
                        className={`font-semibold ${failing ? 'text-bad' : paused ? 'text-warn' : 'text-ok'}`}
                      >
                        <span className="font-normal text-muted md:hidden">Last sync </span>
                        {paused
                          ? 'paused'
                          : failing
                            ? p.lastSyncDetail.replace(/^401 /, '') || 'failed'
                            : p.lastSyncAt
                              ? ago(p.lastSyncAt)
                              : 'not yet'}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          <p className="vx-note-text m-0">
            Each folder holds only what that project put in its shared-knowledge-hub folder: no
            source code.
          </p>
        </div>
        <aside className="flex flex-col gap-3.5">
          <div className="vx-dark-card flex flex-col gap-3 p-5">
            <h2 className="m-0 font-sans text-[17px] font-bold">Connect your project</h2>
            <p className="m-0 text-sm leading-normal text-on-dark-muted">
              Fill in the project name and get a personal one-line command. Paste it in your
              project. Done.
            </p>
            <Link href="/connect" className="vx-btn vx-btn-primary border-0">
              Connect a project
            </Link>
          </div>
          <div className="vx-card flex flex-col gap-2 p-4">
            <h2 className="m-0 font-sans text-[15px] font-bold">Works with</h2>
            <p className="m-0 text-sm leading-normal text-muted">
              GitHub and Forgejo repos sync on every push. Folders not in Git use{' '}
              <code className="font-mono text-[13px]">vorldx sync</code>.
            </p>
          </div>
        </aside>
      </div>
    </Page>
  );
}
