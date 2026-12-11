import type { Metadata } from 'next';
import Link from 'next/link';
import { Page, PageTitle } from '@/components/layout/page';
import { EmptyState } from '@/components/ui/notice';
import { LogCardView } from '@/features/logs/log-card';
import { LogFilters } from '@/features/logs/log-filters';
import { requirePageCaller } from '@/server/auth/guards';
import { logBoard } from '@/server/logs/board';
import { istDate } from '@/server/lib/format';

export const metadata: Metadata = { title: 'Daily logs' };
export const dynamic = 'force-dynamic';

export default async function LogsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; date?: string }>;
}) {
  const caller = await requirePageCaller('/vorldx/logs');
  const params = await searchParams;
  const today = istDate();
  const view = params.view === 'week' ? 'week' : 'day';
  const day =
    params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) && params.date <= today
      ? params.date
      : today;
  const board = await logBoard(view, day);
  return (
    <Page caller={caller} current="logs">
      <PageTitle title={board.heading}>
        From projects/&lt;name&gt;/project-development-log/ · each report arrives at 19:00 and is
        saved like any other file
      </PageTitle>
      <LogFilters view={view} day={day} today={today} />
      {board.cards.length === 0 ? (
        <EmptyState title="No connected projects yet">
          Reports appear here once projects are connected.{' '}
          <Link className="vx-link" href="/connect">
            Connect a project
          </Link>
        </EmptyState>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {board.cards.map((card) => (
            <LogCardView key={card.project} card={card} />
          ))}
          {board.total ? <LogCardView card={board.total} /> : null}
        </div>
      )}
      <p className="mt-6 text-sm text-muted">
        Daily logs skip review so they arrive on time; the rest of the hub still needs approval.
        {caller.isMaintainer ? (
          <>
            {' '}
            <Link className="vx-link" href="/vorldx/logs/digest">
              Phone digest
            </Link>
          </>
        ) : null}
      </p>
    </Page>
  );
}
