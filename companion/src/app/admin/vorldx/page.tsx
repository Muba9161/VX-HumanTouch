import type { Metadata } from 'next';
import Link from 'next/link';
import { Dot } from '@/components/ui/badge';
import { ActionButton } from '@/features/admin/action-button';
import { NewDivision } from '@/features/admin/new-division';
import { adminOverview, type Tone } from '@/server/admin/overview';
import { requirePageCaller } from '@/server/auth/guards';
import { ago } from '@/server/lib/format';

export const metadata: Metadata = { title: 'Overview' };
export const dynamic = 'force-dynamic';

const NOTE: Record<Tone, string> = {
  plain: 'text-muted',
  ok: 'font-semibold text-ok',
  warn: 'font-semibold text-bad',
};

export default async function AdminOverviewPage() {
  const caller = await requirePageCaller('/admin/vorldx');
  if (!caller.isExec) return null;
  const overview = await adminOverview(caller);
  const n = overview.alerts.length;
  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">
            {n === 0
              ? 'Everything is running'
              : `${n} ${n === 1 ? 'thing needs' : 'things need'} you`}
          </h1>
          <p className="text-muted">checked {ago(overview.checkedAt)}</p>
        </div>
        <div className="flex flex-wrap items-start gap-2">
          <Link href="/admin/vorldx/employees#add" className="vx-btn vx-btn-primary">
            Add employee
          </Link>
          <NewDivision />
          <ActionButton url="/vorldx/api/admin/backups" label="Back up now" busyLabel="Starting…" />
        </div>
      </div>

      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {overview.tiles.map((t) => (
          <li key={t.label} className="vx-card p-4">
            <p className="text-sm text-muted">{t.label}</p>
            <p className="mt-1 text-3xl font-semibold">{t.value}</p>
            <p className={`mt-1 text-[13px] ${NOTE[t.tone]}`}>{t.note}</p>
          </li>
        ))}
      </ul>

      <section aria-labelledby="attention">
        <h2 id="attention" className="mb-2 text-lg font-semibold">
          Needs attention
        </h2>
        {n === 0 ? (
          <p className="vx-card px-4 py-4 text-muted">Nothing needs you right now.</p>
        ) : (
          <ul className="vx-card divide-y divide-[var(--vx-border)]">
            {overview.alerts.map((a) => (
              <li key={a.text} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <Dot
                  level={a.level === 'bad' ? 'bad' : 'warn'}
                  label={a.level === 'bad' ? 'Urgent' : 'Warning'}
                />
                <p className="min-w-0 flex-1 text-[15px]">{a.text}</p>
                <a href={a.href} className="vx-btn vx-btn-sm">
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
