import type { Metadata } from 'next';
import Link from 'next/link';
import { Page, PageTitle } from '@/components/layout/page';
import { LogCardView } from '@/features/logs/log-card';
import { LogFilters } from '@/features/logs/log-filters';
import { requirePageCaller } from '@/server/auth/guards';
import { logBoard } from '@/server/logs/board';
import { istDate } from '@/server/lib/format';

export const metadata: Metadata = { title: 'Daily logs' };
export const dynamic = 'force-dynamic';

/** Canvas: Daily logs in the hub. */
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
      <PageTitle title={board.heading} actions={<LogFilters view={view} day={day} today={today} />}>
        From projects/&lt;name&gt;/project-development-log/ · each report arrives at 19:00 and is
        saved like any other file
      </PageTitle>
      {board.cards.length === 0 ? (
        <div className="vx-card p-6 text-[15px] text-muted">
          No connected projects yet, so there are no reports. Reports appear here once projects are
          connected.{' '}
          <Link className="vx-link" href="/connect">
            Connect a project
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          {board.cards.map((card) => (
            <LogCardView key={card.project} card={card} />
          ))}
          {board.total ? <LogCardView card={board.total} /> : null}
        </div>
      )}
      <p className="vx-note-text m-0">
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
