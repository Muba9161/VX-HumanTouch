import type { Metadata } from 'next';
import Link from 'next/link';
import { Dot } from '@/components/ui/badge';
import { Forbidden } from '@/components/ui/forbidden';
import { requirePageCaller } from '@/server/auth/guards';
import { digestLine, logBoard, type CardState } from '@/server/logs/board';
import { dateFromIst, istDate } from '@/server/lib/format';

export const metadata: Metadata = { title: 'Daily digest' };
export const dynamic = 'force-dynamic';

const LEVEL: Record<CardState, 'ok' | 'bad' | 'neutral'> = {
  'On track': 'ok',
  'Quiet day': 'ok',
  Blocked: 'bad',
  'No report': 'neutral',
};

/** Canvas: Daily digest on phone (19:05), for leadership and maintainers. */
export default async function DigestPage() {
  const caller = await requirePageCaller('/vorldx/logs/digest');
  const day = istDate();
  const longDate = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
    .format(dateFromIst(day))
    .replace(' ', ', ');
  const board = caller.isMaintainer ? await logBoard('day', day) : null;
  const counts = board
    ? [
        { n: board.counts.onTrack, label: 'on track', cls: 'text-ok' },
        { n: board.counts.blocked, label: 'blocked', cls: 'text-bad' },
        { n: board.counts.noReport, label: 'no report', cls: 'text-muted' },
      ]
    : [];
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[430px] flex-col">
      <header className="flex flex-col gap-1 bg-nav px-4 pb-3 pt-6 text-nav-text">
        <Link
          href="/vorldx/logs"
          className="self-start text-[13px] text-on-dark-muted no-underline hover:underline"
        >
          Daily digest · 19:05
        </Link>
        <h1 className="m-0 font-display text-[22px] font-semibold">{longDate}</h1>
      </header>
      <main id="main" className="flex flex-1 flex-col gap-3 px-4 py-3.5">
        {!board ? (
          <Forbidden who="leadership and Knowledge-Maintainers" />
        ) : (
          <>
            <div className="grid grid-cols-3 gap-2">
              {counts.map((c) => (
                <div
                  key={c.label}
                  className="flex flex-col gap-0.5 rounded-xl border border-line bg-raised p-2.5"
                >
                  <b className="font-display text-2xl">{c.n}</b>
                  <span className={`text-[13px] font-semibold ${c.cls}`}>{c.label}</span>
                </div>
              ))}
            </div>
            {board.cards.length === 0 ? (
              <p className="m-0 rounded-xl border border-line bg-raised p-3.5 text-sm text-muted">
                No connected projects yet.
              </p>
            ) : (
              <ul className="m-0 flex list-none flex-col gap-3 p-0">
                {board.cards.map((c) => (
                  <li key={c.project}>
                    <a
                      href={c.url ?? '/vorldx/logs'}
                      className="flex flex-col gap-1 rounded-xl border border-line bg-raised px-3.5 py-3 text-text no-underline hover:bg-hover"
                    >
                      <span className="flex items-center gap-2">
                        <Dot level={LEVEL[c.state]} label={c.state} />
                        <b className="text-[15px]">{c.project}</b>
                      </span>
                      <span className="text-sm leading-snug text-muted">{digestLine(c)}</span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex-1" />
            <Link
              href="/vorldx/logs"
              className="vx-btn vx-btn-primary min-h-[50px] rounded-xl text-base"
            >
              Open all reports
            </Link>
            <p className="vx-note-text m-0 text-center">For leadership and maintainers.</p>
          </>
        )}
      </main>
    </div>
  );
}
