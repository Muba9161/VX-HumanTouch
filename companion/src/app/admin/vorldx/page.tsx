import type { Metadata } from 'next';
import Link from 'next/link';
import { Dot } from '@/components/ui/badge';
import { ActionButton } from '@/features/admin/action-button';
import { NewDivision } from '@/features/admin/new-division';
import { adminOverview, type Tone } from '@/server/admin/overview';
import { requirePageCaller } from '@/server/auth/guards';
import { ago, plural } from '@/server/lib/format';

export const metadata: Metadata = { title: 'Overview' };
export const dynamic = 'force-dynamic';

const NOTE: Record<Tone, string> = {
  plain: 'text-muted',
  ok: 'font-semibold text-ok',
  warn: 'font-semibold text-bad',
};

/** Canvas: Admin overview. */
export default async function AdminOverviewPage() {
  const caller = await requirePageCaller('/admin/vorldx');
  if (!caller.isExec) return null;
  const overview = await adminOverview(caller);
  const n = overview.alerts.length;
  const urgent = overview.alerts.some((a) => a.level === 'bad');
  return (
    <div className="flex flex-col gap-[18px] px-4 py-5 sm:px-8 sm:py-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="vx-h1">{urgent ? 'Something needs you' : 'Everything is running'}</h1>
          <span className="vx-sub">
            {n === 0 ? 'Nothing needs you' : `${plural(n, 'thing')} need${n === 1 ? 's' : ''} you`}{' '}
            · checked {ago(overview.checkedAt)}
          </span>
        </div>
        <div className="flex flex-wrap items-start gap-2">
          <Link
            href="/admin/vorldx/employees#add"
            className="vx-btn vx-btn-primary sm:min-h-[42px] text-sm"
          >
            Add employee
          </Link>
          <NewDivision />
          <ActionButton url="/vorldx/api/admin/backups" label="Back up now" busyLabel="Starting…" />
        </div>
      </div>

      <ul className="m-0 grid list-none grid-cols-1 gap-3.5 p-0 sm:grid-cols-2 xl:grid-cols-3">
        {overview.tiles.map((t) => (
          <li key={t.label} className="vx-card flex flex-col gap-1 p-4">
            <span className="text-sm text-muted">{t.label}</span>
            <b className="font-display text-[30px] leading-tight">{t.value}</b>
            <span className={`text-[13px] ${NOTE[t.tone]}`}>{t.note}</span>
          </li>
        ))}
      </ul>

      <section className="vx-table" aria-labelledby="attention">
        <h2
          id="attention"
          className="vx-table-head m-0 flex h-11 items-center px-4 font-sans text-sm text-text"
        >
          Needs attention
        </h2>
        {n === 0 ? (
          <p className="m-0 px-4 py-4 text-sm text-muted">Nothing needs you right now.</p>
        ) : (
          <ul className="m-0 list-none p-0">
            {overview.alerts.map((a) => (
              <li
                key={a.text}
                className="vx-row flex min-h-14 flex-wrap items-center gap-3 px-4 py-2"
              >
                <Dot
                  level={a.level === 'bad' ? 'bad' : 'warn'}
                  label={a.level === 'bad' ? 'Urgent' : 'Warning'}
                />
                <span className="min-w-0 flex-1 text-sm leading-snug">{a.text}</span>
                <a href={a.href} className="vx-btn vx-btn-sm flex-none">
                  {a.action}
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
