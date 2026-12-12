import type { Metadata } from 'next';
import Link from 'next/link';
import { Page } from '@/components/layout/page';
import { Notice } from '@/components/ui/notice';
import { NothingIsLost } from '@/features/versions/help-panel';
import { requirePageCaller } from '@/server/auth/guards';
import { encodePath } from '@/server/forgejo/client';
import { istDateTime, shortDay } from '@/server/lib/format';
import { pageErrorMessage } from '@/server/lib/page-error';
import { fileHistory, parseFileRef, type Version } from '@/server/versions/history';

export const metadata: Metadata = { title: 'Versions' };
export const dynamic = 'force-dynamic';

type Search = { repo?: string; path?: string };

/** Canvas: File version history. */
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

  if (error || !ref) {
    return (
      <Page caller={caller} current="versions">
        <Notice tone="bad" title="Cannot show this history">
          {error}
        </Notice>
      </Page>
    );
  }
  const name = ref.path.split('/').at(-1) ?? '';
  const folders = ref.path.split('/').slice(0, -1);
  const filePath = encodePath(ref.path);
  return (
    <Page caller={caller} current="versions">
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="flex min-w-0 flex-col gap-3.5">
          <span className="text-sm text-muted">
            {folders.length ? `${folders.join(' / ')} /` : ref.repo}
          </span>
          <h1 className="vx-h1 text-2xl [overflow-wrap:anywhere]">{name}</h1>
          <nav aria-label="File views" className="flex flex-wrap gap-1.5">
            <a className="vx-pill" href={`/${ref.repo}/src/branch/main/${filePath}`}>
              View
            </a>
            <span className="vx-pill vx-pill-active" aria-current="page">
              History · {versions.length} {versions.length === 1 ? 'version' : 'versions'}
            </span>
            <a className="vx-pill" href={`/${ref.repo}/blame/branch/main/${filePath}`}>
              Who wrote each line
            </a>
          </nav>
          <div className="vx-table">
            {versions.length === 0 ? (
              <p className="m-0 px-4 py-6 text-[15px] text-muted">
                No saved versions yet. The file appears here once a change to it is merged into
                main.
              </p>
            ) : (
              <ol className="m-0 list-none p-0">
                {versions.map((v, i) => {
                  const current = i === 0;
                  const first = i === versions.length - 1 && versions.length > 1;
                  return (
                    <li
                      key={v.sha}
                      className={`vx-row flex min-h-16 flex-wrap items-center gap-3.5 px-4 py-2.5 sm:flex-nowrap ${current ? 'bg-[var(--vx-primary-light-7)]' : ''}`}
                    >
                      <span
                        aria-hidden
                        className={`size-3 flex-none rounded-full border-2 border-primary ${current ? 'bg-primary' : 'bg-raised'}`}
                      />
                      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <b className="break-words text-[15px] font-semibold">{v.message}</b>
                        <span className="text-[13px] text-muted">
                          {v.author} ·{' '}
                          <time dateTime={v.date.toISOString()} title={istDateTime(v.date)}>
                            {shortDay(v.date)}
                          </time>
                          {v.pr ? ` · #${v.pr}` : ''} ·{' '}
                          <span className="font-mono">{v.sha.slice(0, 8)}</span>
                        </span>
                      </div>
                      {current || first ? (
                        <span className="flex-none rounded-full bg-primary-soft px-2.5 py-0.5 text-xs font-semibold text-primary">
                          {current ? 'Current' : 'First'}
                        </span>
                      ) : null}
                      {!current ? (
                        <Link
                          className="vx-btn vx-btn-sm flex-none"
                          href={`/vorldx/versions/compare?${new URLSearchParams({ repo: ref!.repo, path: ref!.path, from: v.sha })}`}
                          aria-label={`Compare the version of ${shortDay(v.date)} with today's`}
                        >
                          Compare
                        </Link>
                      ) : null}
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        </div>
        <NothingIsLost />
      </div>
    </Page>
  );
}
