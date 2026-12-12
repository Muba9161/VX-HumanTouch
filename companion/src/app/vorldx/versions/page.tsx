import type { Metadata } from 'next';
import Link from 'next/link';
import { Page } from '@/components/layout/page';
import { Badge } from '@/components/ui/badge';
import { EmptyState, Notice } from '@/components/ui/notice';
import { NothingIsLost } from '@/features/versions/help-panel';
import { requirePageCaller } from '@/server/auth/guards';
import { istDateTime, shortDay } from '@/server/lib/format';
import { pageErrorMessage } from '@/server/lib/page-error';
import { fileHistory, parseFileRef, versionLinks, type Version } from '@/server/versions/history';

export const metadata: Metadata = { title: 'Versions' };
export const dynamic = 'force-dynamic';

type Search = { repo?: string; path?: string };

export default async function VersionsPage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const caller = await requirePageCaller(
    `/vorldx/versions?${new URLSearchParams(params as Record<string, string>)}`,
  );
  let ref: { repo: string; path: string } | null = null;
  let versions: Version[] = [];
  let error: string | null = null;
  try {
    ref = parseFileRef(params);
    versions = await fileHistory(caller, ref.repo, ref.path);
  } catch (err) {
    error = pageErrorMessage(err);
  }
  const name = ref?.path.split('/').at(-1) ?? '';
  const folders = ref?.path.split('/').slice(0, -1) ?? [];

  return (
    <Page caller={caller} current="versions">
      {error || !ref ? (
        <Notice tone="bad" title="Cannot show this history">
          {error}
        </Notice>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
          <div className="min-w-0">
            <p className="text-sm text-muted">
              {folders.length ? `${folders.join(' / ')} /` : ref.repo}
            </p>
            <h1 className="break-words text-2xl font-semibold">{name}</h1>
            <div className="mb-4 mt-2 flex flex-wrap gap-2">
              <a
                className="vx-btn vx-btn-sm"
                href={`/${ref.repo}/src/branch/main/${ref.path.split('/').map(encodeURIComponent).join('/')}`}
              >
                View
              </a>
            </div>
            <h2 className="mb-2 text-lg font-semibold">
              History · {versions.length} {versions.length === 1 ? 'version' : 'versions'}
            </h2>
            {versions.length === 0 ? (
              <EmptyState title="No saved versions yet">
                The file appears here once a change to it is merged into main.
              </EmptyState>
            ) : (
              <ol className="vx-card divide-y divide-[var(--vx-border)]">
                {versions.map((v, i) => (
                  <li key={v.sha} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="break-words font-semibold">{v.message}</p>
                      <p className="text-sm text-muted">
                        {v.author} ·{' '}
                        <time dateTime={v.date.toISOString()} title={istDateTime(v.date)}>
                          {shortDay(v.date)}
                        </time>
                        {v.pr ? ` · #${v.pr}` : ''} ·{' '}
                        <span className="font-mono">{v.sha.slice(0, 8)}</span>
                      </p>
                    </div>
                    {i === 0 ? <Badge tone="ok">current</Badge> : null}
                    <a
                      className="vx-btn vx-btn-sm"
                      href={versionLinks(ref!.repo, ref!.path, v.sha).download}
                    >
                      Download
                    </a>
                    {i > 0 ? (
                      <Link
                        className="vx-btn vx-btn-sm"
                        href={`/vorldx/versions/compare?${new URLSearchParams({ repo: ref!.repo, path: ref!.path, from: v.sha })}`}
                        aria-label={`Compare the version of ${shortDay(v.date)} with today's`}
                      >
                        Compare
                      </Link>
                    ) : null}
                  </li>
                ))}
              </ol>
            )}
          </div>
          <NothingIsLost />
        </div>
      )}
    </Page>
  );
}
