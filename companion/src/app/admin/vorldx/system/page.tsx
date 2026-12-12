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
    <div className="grid grid-cols-1 items-start gap-6 px-4 py-5 sm:px-8 sm:py-6 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
      <section className="flex min-w-0 flex-col gap-3.5" aria-labelledby="backups">
        <div className="flex items-center gap-2.5">
          <h1 id="backups" className="vx-h1 flex-1 text-[26px]">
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
        <ul className="vx-table m-0 list-none p-0">
          {backups.length === 0 && !backupError ? (
            <li className="px-3.5 py-4 text-sm text-muted">
              {status?.local
                ? 'Backups run on the server only (nightly at 03:00); this computer keeps none.'
                : 'No backups yet. The first one runs tonight at 03:00.'}
            </li>
          ) : null}
          {backups.map((b) => (
            <li
              key={b.file}
              className="vx-row grid min-h-[50px] grid-cols-[minmax(0,1fr)_auto] items-center gap-2.5 px-3.5 py-1.5 text-sm sm:grid-cols-[minmax(0,1fr)_80px_60px_auto]"
            >
              <span className="font-medium">{backupLabel(b)}</span>
              <span className="text-muted">{humanSize(b.size)}</span>
              <span className="hidden font-semibold text-ok sm:inline">OK</span>
              <RestoreBackup stamp={b.stamp} label={backupLabel(b)} />
            </li>
          ))}
        </ul>
        <p className="m-0 text-sm leading-normal text-muted">
          Keeps the last 7. Each holds the database plus every repository, LFS file and the
          branding. Off-site copy to Cloudflare R2: <b className="text-text">not set up yet</b>.
        </p>
        <p className="vx-box-warn m-0">
          Restoring a backup rolls back the <b>whole portal</b>. To bring back one file, use its
          version history instead.
        </p>
      </section>

      <section className="flex min-w-0 flex-col gap-3.5" aria-labelledby="health">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="health" className="vx-h2">
            System health
          </h2>
          {status ? (
            <span className="text-sm text-muted">checked {ago(new Date(status.checked_at))}</span>
          ) : null}
        </div>
        {!status ? (
          <Notice tone="warn">
            Server health is shown on the server (the host helper did not answer here).
          </Notice>
        ) : (
          <ul className="vx-table m-0 list-none p-0">
            {rows.map((r) => (
              <li
                key={r.label}
                className="vx-row flex min-h-12 items-center gap-2.5 px-3.5 py-1.5 text-sm"
              >
                <Dot
                  level={r.level}
                  label={r.level === 'ok' ? 'OK' : r.level === 'warn' ? 'Check' : 'Problem'}
                />
                <span className="flex-1">{r.label}</span>
                <span className="text-right text-muted">{r.value}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
