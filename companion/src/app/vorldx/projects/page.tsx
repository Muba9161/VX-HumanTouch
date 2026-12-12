import type { Metadata } from 'next';
import Link from 'next/link';
import { Page } from '@/components/layout/page';
import { EmptyState } from '@/components/ui/notice';
import { HostBadge, whereItLives } from '@/features/projects/host-badge';
import { requirePageCaller } from '@/server/auth/guards';
import { getServerEnv, hubRepoFullName } from '@/server/config/env';
import { ago, humanSize } from '@/server/lib/format';
import { listProjects } from '@/server/projects/service';

export const metadata: Metadata = { title: 'Connected projects' };
export const dynamic = 'force-dynamic';

export default async function ProjectsPage() {
  const caller = await requirePageCaller('/vorldx/projects');
  const projects = (await listProjects()).filter((p) => p.status !== 'pending');
  const env = getServerEnv();
  const hub = hubRepoFullName(env);
  return (
    <Page caller={caller} current="projects">
      <nav aria-label="Breadcrumb" className="text-[15px] text-muted">
        <Link href={`/${env.VX_ORG}`} className="hover:underline">
          {env.VX_ORG}
        </Link>{' '}
        /{' '}
        <Link href={`/${hub}`} className="hover:underline">
          {env.VX_HUB_REPO}
        </Link>{' '}
        /{' '}
        <Link href={`/${hub}/src/branch/main/projects`} className="hover:underline">
          projects
        </Link>
      </nav>
      <div className="mb-5 mt-2 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">
          {projects.length} connected {projects.length === 1 ? 'project' : 'projects'}
        </h1>
        <Link href="/connect" className="vx-btn vx-btn-primary">
          Connect your project
        </Link>
      </div>

      {projects.length === 0 ? (
        <EmptyState title="No projects connected yet">
          Connect the project you work on: it takes two steps and never sends source code to the
          hub.
        </EmptyState>
      ) : (
        <div className="vx-card overflow-hidden">
          <div
            className="hidden grid-cols-[1.2fr_1.6fr_1fr_0.8fr_0.9fr] gap-3 border-b border-line bg-strong px-4 py-3 text-sm font-semibold text-muted md:grid"
            aria-hidden
          >
            <span>Folder in hub</span>
            <span>Where the project lives</span>
            <span>Connected by</span>
            <span>Files</span>
            <span>Last sync</span>
          </div>
          <ul>
            {projects.map((p) => {
              const failing = p.lastSyncStatus === 'failed';
              const paused = p.status === 'paused';
              return (
                <li
                  key={p.slug}
                  className="grid gap-1 border-b border-line px-4 py-3 last:border-b-0 md:grid-cols-[1.2fr_1.6fr_1fr_0.8fr_0.9fr] md:items-center md:gap-3"
                >
                  <Link
                    href={`/${hub}/src/branch/main/projects/${p.slug}`}
                    className="font-semibold text-primary hover:underline"
                  >
                    {p.slug}/
                  </Link>
                  <span className="flex min-w-0 flex-col items-start gap-1">
                    <HostBadge host={p.host} />
                    <span className="max-w-full truncate text-sm text-muted">
                      {whereItLives(p.host, p.repoUrl, p.connectedBy)}
                    </span>
                  </span>
                  <span className="text-[15px]">
                    <span className="text-muted md:hidden">Connected by </span>
                    {p.connectedBy}
                    {p.division ? ` · ${p.division}` : ''}
                  </span>
                  <span className="text-[15px]">
                    <span className="text-muted md:hidden">Files </span>
                    {p.files} · {humanSize(p.bytes)}
                  </span>
                  <span
                    className={`text-[15px] font-semibold ${failing ? 'text-bad' : paused ? 'text-warn' : 'text-ok'}`}
                  >
                    <span className="font-normal text-muted md:hidden">Last sync </span>
                    {paused
                      ? 'paused'
                      : failing
                        ? p.lastSyncDetail.replace(/^401 /, '') || 'failed'
                        : ago(p.lastSyncAt)}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      <p className="mt-4 text-sm text-muted">
        Each folder holds only what that project put in its shared-knowledge-hub folder: no source
        code.
      </p>
    </Page>
  );
}
