import type { Metadata } from 'next';
import Link from 'next/link';
import { Page, PageTitle } from '@/components/layout/page';
import { Notice } from '@/components/ui/notice';
import { FileSide } from '@/features/versions/file-side';
import { ReasonForm } from '@/features/versions/reason-form';
import type { Caller } from '@/server/auth/identity';
import { requirePageCaller } from '@/server/auth/guards';
import { shortDay } from '@/server/lib/format';
import { pageErrorMessage } from '@/server/lib/page-error';
import { diffLines } from '@/server/versions/diff';
import {
  checkSha,
  fileAt,
  fileHistory,
  parseFileRef,
  versionLinks,
  type Version,
} from '@/server/versions/history';

export const metadata: Metadata = { title: 'Compare and restore' };
export const dynamic = 'force-dynamic';

type Search = { repo?: string; path?: string; from?: string; to?: string };

/** Both versions of the file and their differences. Throws for bad links or missing access. */
async function loadComparison(caller: Caller, params: Search) {
  const ref = parseFileRef(params);
  const from = checkSha(params.from);
  const versions = await fileHistory(caller, ref.repo, ref.path);
  const to = params.to ? checkSha(params.to) : (versions[0]?.sha ?? 'main');
  const [before, after] = await Promise.all([
    fileAt(caller, ref.repo, ref.path, from),
    fileAt(caller, ref.repo, ref.path, to),
  ]);
  const fromVersion = versions.find((v) => v.sha.startsWith(from));
  const toVersion = versions.find((v) => v.sha.startsWith(to));
  return {
    ref,
    from: fromVersion?.sha ?? from,
    to: toVersion?.sha ?? to,
    fromVersion,
    toVersion,
    toIsCurrent: Boolean(toVersion) && toVersion?.sha === versions[0]?.sha,
    before,
    after,
    diff: before.text !== null && after.text !== null ? diffLines(before.text, after.text) : null,
  };
}

export default async function ComparePage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const caller = await requirePageCaller(
    `/vorldx/versions/compare?${new URLSearchParams(params as Record<string, string>)}`,
  );
  let data: Awaited<ReturnType<typeof loadComparison>> | null = null;
  let error = '';
  try {
    data = await loadComparison(caller, params);
  } catch (err) {
    error = pageErrorMessage(err);
  }
  if (!data) {
    return (
      <Page caller={caller} current="versions">
        <Notice tone="bad" title="Cannot compare these versions">
          {error}
        </Notice>
      </Page>
    );
  }

  const { ref, from, to, fromVersion, toVersion, toIsCurrent, before, after, diff } = data;
  const name = ref.path.split('/').at(-1) ?? ref.path;
  const fromDay = fromVersion ? shortDay(fromVersion.date) : from.slice(0, 8);
  const fromLinks = versionLinks(ref.repo, ref.path, from);
  const historyHref = `/vorldx/versions?${new URLSearchParams({ repo: ref.repo, path: ref.path })}`;
  const side = (v: Version | undefined, sha: string, current: boolean) =>
    v ? (
      <>
        <b>{current ? 'Today' : shortDay(v.date)}</b> · {v.author}
        {v.pr ? ` · #${v.pr}` : ''}
        {current ? ' · current' : ''}
      </>
    ) : (
      <b>{sha.slice(0, 8)}</b>
    );
  return (
    <Page caller={caller} current="versions">
      <Link href={historyHref} className="vx-link self-start text-sm">
        ← Back to history
      </Link>
      <PageTitle
        eyebrow={name}
        title={`Compare ${fromDay} version with ${toIsCurrent ? 'today’s' : `the version of ${toVersion ? shortDay(toVersion.date) : to.slice(0, 8)}`}`}
        actions={
          <>
            <a className="vx-btn min-h-[46px] px-[18px]" href={fromLinks.download}>
              Download {fromDay} version
            </a>
            <button
              type="submit"
              form="restore-form"
              className="vx-btn vx-btn-primary hidden min-h-[46px] border-0 px-[18px] sm:inline-flex"
            >
              Restore this version
            </button>
          </>
        }
      />
      {diff && !diff.changed ? <Notice tone="info">These two versions are the same.</Notice> : null}
      {diff?.tooLong ? (
        <Notice tone="info">
          The files are long, so every line between the first and last change is marked.
        </Notice>
      ) : null}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <FileSide
          heading={side(fromVersion, from, false)}
          file={before}
          lines={diff?.before ?? null}
          path={ref.path}
          downloadUrl={fromLinks.download}
        />
        <FileSide
          heading={side(toVersion, to, toIsCurrent)}
          file={after}
          lines={diff?.after ?? null}
          path={ref.path}
          downloadUrl={versionLinks(ref.repo, ref.path, to).download}
        />
      </div>
      <section
        id="restore"
        className="grid grid-cols-1 items-center gap-5 rounded-[14px] border-2 border-primary bg-raised p-[18px] md:grid-cols-2"
        aria-labelledby="restore-title"
      >
        <div className="flex flex-col gap-1.5">
          <h2 id="restore-title" className="m-0 font-sans text-base font-bold">
            Restore this version
          </h2>
          <p className="m-0 text-sm leading-normal text-muted">
            Opens pull request{' '}
            <b className="text-text">
              “Restore {name} to {fromDay} version”
            </b>
            . A maintainer approves it like any other change. The newer version stays in history.
          </p>
        </div>
        <ReasonForm
          formId="restore-form"
          headerSubmit
          endpoint="/vorldx/api/versions/restore"
          payload={{ repo: ref.repo, path: ref.path, version: from }}
          submitLabel="Restore this version"
          question="Why are you restoring it?"
          done="A maintainer reviews it like any other change."
        />
      </section>
      <p className="vx-note-text m-0">
        For decks, PDFs and videos the two sides show previews and file sizes instead of text.
      </p>
    </Page>
  );
}
