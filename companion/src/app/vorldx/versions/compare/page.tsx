import type { Metadata } from 'next';
import Link from 'next/link';
import { Page } from '@/components/layout/page';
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

function label(v: Version | undefined, sha: string, current: boolean): string {
  if (!v) return sha.slice(0, 8);
  return [
    current ? 'Today' : shortDay(v.date),
    v.author,
    v.pr ? `#${v.pr}` : null,
    current ? 'current' : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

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
  return (
    <Page caller={caller} current="versions">
      <Link href={historyHref} className="vx-link text-sm">
        ← Back to history
      </Link>
      <h1 className="mt-2 break-words text-2xl font-semibold">{name}</h1>
      <p className="mt-1 text-muted">
        Compare {fromDay} version with{' '}
        {toIsCurrent
          ? 'today’s'
          : `the version of ${toVersion ? shortDay(toVersion.date) : to.slice(0, 8)}`}
      </p>
      <div className="mb-5 mt-3 flex flex-wrap gap-2">
        <a className="vx-btn" href={fromLinks.download}>
          Download {fromDay} version
        </a>
        <a className="vx-btn vx-btn-primary" href="#restore">
          Restore this version
        </a>
      </div>
      {diff && !diff.changed ? <Notice tone="info">These two versions are the same.</Notice> : null}
      {diff?.tooLong ? (
        <Notice tone="info">
          The files are long, so every line between the first and last change is marked.
        </Notice>
      ) : null}
      <div className="mt-3 grid gap-4 md:grid-cols-2">
        <FileSide
          heading={label(fromVersion, from, false)}
          file={before}
          lines={diff?.before ?? null}
          path={ref.path}
          downloadUrl={fromLinks.download}
        />
        <FileSide
          heading={label(toVersion, to, toIsCurrent)}
          file={after}
          lines={diff?.after ?? null}
          path={ref.path}
          downloadUrl={versionLinks(ref.repo, ref.path, to).download}
        />
      </div>
      <section
        id="restore"
        className="vx-card mt-6 grid gap-3 p-4 sm:p-6"
        aria-labelledby="restore-title"
      >
        <h2 id="restore-title" className="text-lg font-semibold">
          Restore this version
        </h2>
        <p className="text-[15px] text-muted">
          Opens pull request “Restore {name} to {fromDay} version”. A maintainer approves it like
          any other change. The newer version stays in history.
        </p>
        <ReasonForm
          endpoint="/vorldx/api/versions/restore"
          payload={{ repo: ref.repo, path: ref.path, version: from }}
          submitLabel="Restore this version"
          question="Why are you restoring it?"
          done="A maintainer reviews it like any other change."
        />
      </section>
      <p className="mt-4 text-sm text-muted">
        For decks, PDFs and videos the two sides show previews and file sizes instead of text.
      </p>
    </Page>
  );
}
