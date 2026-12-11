import type { Metadata } from 'next';
import Link from 'next/link';
import { Dot } from '@/components/ui/badge';
import { Forbidden } from '@/components/ui/forbidden';
import { SiteHeader } from '@/components/layout/site-header';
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
  }).format(dateFromIst(day));
  return (
    <>
      <SiteHeader caller={caller} current="logs" />
      <main id="main" className="mx-auto w-full max-w-md px-3 py-6">
        {!caller.isMaintainer ? (
          <Forbidden who="leadership and Knowledge-Maintainers" />
        ) : (
          <Digest day={day} longDate={longDate} />
        )}
      </main>
    </>
  );
}

async function Digest({ day, longDate }: { day: string; longDate: string }) {
  const board = await logBoard('day', day);
  const counts = [
    { n: board.counts.onTrack, label: 'on track', cls: 'text-ok' },
    { n: board.counts.blocked, label: 'blocked', cls: 'text-bad' },
    { n: board.counts.noReport, label: 'no report', cls: 'text-muted' },
  ];
  return (
    <div className="grid gap-4">
      <div>
        <p className="text-sm font-semibold text-muted">Daily digest · 19:05</p>
        <h1 className="text-2xl font-semibold">{longDate.replace(' ', ', ')}</h1>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {counts.map((c) => (
          <div key={c.label} className="vx-card px-3 py-3 text-center">
            <p className={`text-2xl font-semibold ${c.cls}`}>{c.n}</p>
            <p className="text-sm text-muted">{c.label}</p>
          </div>
        ))}
      </div>
      <ul className="vx-card divide-y divide-[var(--vx-border)]">
        {board.cards.length === 0 ? (
          <li className="px-4 py-4 text-muted">No connected projects yet.</li>
        ) : null}
        {board.cards.map((c) => (
          <li key={c.project} className="flex gap-3 px-4 py-3">
            <span className="pt-1.5">
              <Dot level={LEVEL[c.state]} label={c.state} />
            </span>
            <div className="min-w-0">
              <p className="font-semibold">{c.project}</p>
              <p className="text-[15px] text-muted">{digestLine(c)}</p>
            </div>
          </li>
        ))}
      </ul>
      <Link href="/vorldx/logs" className="vx-btn vx-btn-primary w-full">
        Open all reports
      </Link>
      <p className="text-center text-sm text-muted">For leadership and maintainers.</p>
    </div>
  );
}
