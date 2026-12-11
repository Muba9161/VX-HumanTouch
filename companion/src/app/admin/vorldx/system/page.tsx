import type { Metadata } from 'next';
import { Dot } from '@/components/ui/badge';
import { Notice } from '@/components/ui/notice';
import { ActionButton } from '@/features/admin/action-button';
import { RestoreBackup } from '@/features/admin/restore-backup';
import {
  backupLabel,
  healthRows,
  listBackups,
  systemStatus,
  type Backup,
} from '@/server/admin/system';
import { requirePageCaller } from '@/server/auth/guards';
import { ago, humanSize } from '@/server/lib/format';
import { pageErrorMessage } from '@/server/lib/page-error';

export const metadata: Metadata = { title: 'Backups & system' };
export const dynamic = 'force-dynamic';

export default async function SystemPage() {
  const caller = await requirePageCaller('/admin/vorldx/system');
  if (!caller.isExec) return null;
  let backups: Backup[] = [];
  let backupError: string | null = null;
  const [status, listed] = await Promise.all([
    systemStatus(caller).catch(() => null),
    listBackups(caller).catch((err: unknown) => err),
  ]);
  if (Array.isArray(listed)) backups = listed;
  else backupError = pageErrorMessage(listed);
  const rows = status ? healthRows(status) : [];
  const lastFailed = status?.backups.last && !status.backups.last.ok;

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="grid content-start gap-3" aria-labelledby="backups">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 id="backups" className="text-2xl font-semibold">
            Nightly backups
          </h1>
          <ActionButton
            url="/vorldx/api/admin/backups"
            label="Back up now"
            busyLabel="Starting…"
            variant="primary"
          />
        </div>
        {backupError ? <Notice tone="bad">{backupError}</Notice> : null}
        {lastFailed ? (
          <Notice tone="bad">
            The last backup failed. Run Back up now, and check: vorldx-hub logs companion
          </Notice>
        ) : null}
        <ul className="vx-card divide-y divide-[var(--vx-border)]">
          {backups.length === 0 && !backupError ? (
            <li className="px-4 py-4 text-muted">
              No backups yet. The first one runs tonight at 03:00.
            </li>
          ) : null}
          {backups.map((b) => (
            <li key={b.file} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <span className="min-w-0 flex-1 font-semibold">{backupLabel(b)}</span>
              <span className="text-[15px] text-muted">{humanSize(b.size)}</span>
              <span className="text-[13px] font-semibold text-ok">OK</span>
              <RestoreBackup stamp={b.stamp} label={backupLabel(b)} />
            </li>
          ))}
        </ul>
        <p className="text-sm text-muted">
          Keeps the last 7. Each holds the database plus every repository, LFS file and the
          branding. Off-site copy to Cloudflare R2: not set up yet.
        </p>
        <p className="text-sm text-muted">
          Restoring a backup rolls back the whole portal. To bring back one file, use its version
          history instead.
        </p>
      </section>

      <section className="grid content-start gap-3" aria-labelledby="health">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="health" className="text-2xl font-semibold">
            System health
          </h2>
          {status ? (
            <span className="text-sm text-muted">checked {ago(new Date(status.checked_at))}</span>
          ) : null}
        </div>
        {!status ? (
          <Notice tone="warn">
            Server health is not available right now (the host helper did not answer).
          </Notice>
        ) : (
          <ul className="vx-card divide-y divide-[var(--vx-border)]">
            {rows.map((r) => (
              <li key={r.label} className="flex items-center gap-3 px-4 py-3">
                <Dot
                  level={r.level}
                  label={r.level === 'ok' ? 'OK' : r.level === 'warn' ? 'Check' : 'Problem'}
                />
                <span className="flex-1 font-semibold">{r.label}</span>
                <span className="text-right text-[15px] text-muted">{r.value}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
