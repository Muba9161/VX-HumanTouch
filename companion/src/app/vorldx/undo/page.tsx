import type { Metadata } from 'next';
import { Page, PageTitle } from '@/components/layout/page';
import { Notice } from '@/components/ui/notice';
import { ReasonForm } from '@/features/versions/reason-form';
import type { Caller } from '@/server/auth/identity';
import { requirePageCaller } from '@/server/auth/guards';
import { hubRepoFullName } from '@/server/config/env';
import { viaForgejo } from '@/server/forgejo/client';
import { getPull } from '@/server/forgejo/hub';
import { shortDay } from '@/server/lib/format';
import { NotFoundError } from '@/server/lib/http';
import { pageErrorMessage } from '@/server/lib/page-error';
import { parseOrThrow, repoSchema } from '@/server/lib/validation';

export const metadata: Metadata = { title: 'Undo this change' };
export const dynamic = 'force-dynamic';

type Search = { repo?: string; pr?: string };

async function loadPull(caller: Caller, params: Search) {
  const repo = parseOrThrow(repoSchema, params.repo || hubRepoFullName());
  const number = Number(params.pr);
  if (!Number.isInteger(number) || number <= 0)
    throw new NotFoundError('That pull request was not found.');
  const pull = await viaForgejo(
    () => getPull(caller.auth, number, repo),
    'That pull request was not found.',
  );
  if (!pull) throw new NotFoundError('That pull request was not found.');
  return { repo, pull };
}

export default async function UndoPage({ searchParams }: { searchParams: Promise<Search> }) {
  const params = await searchParams;
  const caller = await requirePageCaller(
    `/vorldx/undo?${new URLSearchParams(params as Record<string, string>)}`,
  );
  let data: Awaited<ReturnType<typeof loadPull>> | null = null;
  let error = '';
  try {
    data = await loadPull(caller, params);
  } catch (err) {
    error = pageErrorMessage(err);
  }
  const pull = data?.pull;
  return (
    <Page caller={caller} current="versions" narrow>
      <PageTitle title="Need to go back?" />
      {!data || !pull ? (
        <Notice tone="bad">{error}</Notice>
      ) : !pull.merged ? (
        <Notice tone="warn">
          #{pull.number} is not merged, so there is nothing to undo. Close it instead if it is not
          wanted.
        </Notice>
      ) : (
        <div className="grid gap-4">
          <div className="vx-card flex flex-col gap-1 p-4">
            <p className="font-semibold">
              #{pull.number} {pull.title}
            </p>
            <p className="text-sm text-muted">
              by {pull.user?.login ?? 'someone'} · merged{' '}
              {pull.merged_at ? shortDay(new Date(pull.merged_at)) : ''}
              {pull.merged_by ? ` by ${pull.merged_by.login}` : ''}
            </p>
          </div>
          <p className="text-[15px]">
            Undo this change opens a new pull request that reverses #{pull.number}. A maintainer
            approves it like any other change, and this version stays in history.
          </p>
          <ReasonForm
            formId="undo-form"
            endpoint="/vorldx/api/versions/undo"
            payload={{ repo: data.repo, pr: pull.number }}
            submitLabel="Undo this change"
            question="Why are you undoing it?"
            done="When it is merged, the change is reversed; nothing is deleted from history."
          />
        </div>
      )}
    </Page>
  );
}
