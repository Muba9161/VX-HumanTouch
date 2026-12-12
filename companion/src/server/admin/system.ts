import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { audit } from '@/server/audit';
import { requireExec, type Caller } from '@/server/auth/identity';
import { getServerEnv } from '@/server/config/env';
import { runHelper, runHelperJson } from '@/server/host/helper';
import { ago, dayAndTime, humanSize, istDate } from '@/server/lib/format';
import { ValidationError } from '@/server/lib/http';
import { str } from '@/server/lib/validation';

/** Backups & system page: the server's health, the last 7 backups, back up and restore. */

export interface SystemStatus {
  checked_at: string;
  /** Set by the local development helper: backups and the runner exist on the server only. */
  local?: boolean;
  site: { http_status: number; ok: boolean; cert_days_left: number | null };
  forgejo: { version: string; state: string; since: string };
  database: { forgejo: string; postgres_version: string; size: number };
  runner: { state: string };
  companion: { state: string };
  disk: { total: number; used: number };
  memory: { total: number; used: number };
  smtp: { enabled: boolean; host: string };
  backups: {
    count: number;
    last: { file: string; finished_at: string; size: number; ok: boolean } | null;
  };
}

export interface Backup {
  file: string;
  size: number;
  created_at: string;
  date: string;
  stamp: string;
}

const STALE_MS = 5 * 60_000;

async function readStatusFile(): Promise<SystemStatus | null> {
  try {
    return JSON.parse(
      await readFile(path.join(getServerEnv().VX_DATA_DIR, 'status.json'), 'utf8'),
    ) as SystemStatus;
  } catch {
    return null;
  }
}

/** The status vorldx-hub last wrote; refreshed through the helper when older than 5 minutes. */
export async function systemStatus(caller: Caller, fresh = false): Promise<SystemStatus | null> {
  requireExec(caller);
  const cached = await readStatusFile();
  if (!fresh && cached && Date.now() - new Date(cached.checked_at).getTime() < STALE_MS)
    return cached;
  try {
    return await runHelperJson<SystemStatus>({ cmd: 'status', actor: caller.login });
  } catch (err) {
    console.error('[system] status refresh failed:', err instanceof Error ? err.message : err);
    return cached;
  }
}

export type HealthLevel = 'ok' | 'warn' | 'bad';
export interface HealthRow {
  label: string;
  value: string;
  level: HealthLevel;
}

/** Canvas: System health rows. */
export function healthRows(s: SystemStatus): HealthRow[] {
  const cert = s.site.cert_days_left;
  const diskPct = s.disk.total ? (s.disk.used / s.disk.total) * 100 : 0;
  const up = s.forgejo.since ? ago(new Date(s.forgejo.since)).replace(/ ago$/, '') : '';
  return [
    {
      label: 'Website and SSL',
      value: !s.site.ok
        ? `not answering (HTTP ${s.site.http_status})`
        : cert === null
          ? 'no certificate yet'
          : `renews in ${cert} days`,
      level: !s.site.ok ? 'bad' : cert !== null && cert <= 14 ? 'warn' : 'ok',
    },
    {
      label: 'Forgejo',
      value: `v${s.forgejo.version} · ${s.forgejo.state === 'active' ? `up ${up}` : s.forgejo.state}`,
      level: s.forgejo.state === 'active' ? 'ok' : 'bad',
    },
    {
      label: 'Database',
      value: `Postgres ${s.database.postgres_version} · ${humanSize(s.database.size)}`,
      level: 'ok',
    },
    {
      label: 'Automation runner',
      value: s.runner.state === 'active' ? 'online' : s.runner.state || 'not installed',
      level: s.runner.state === 'active' ? 'ok' : 'warn',
    },
    {
      label: 'Disk',
      value: `${humanSize(s.disk.used)} of ${humanSize(s.disk.total)}`,
      level: diskPct >= 90 ? 'bad' : diskPct >= 80 ? 'warn' : 'ok',
    },
    {
      label: 'Memory',
      value: `${humanSize(s.memory.used)} of ${humanSize(s.memory.total)}`,
      level: 'ok',
    },
    {
      label: 'Email (SMTP)',
      value: s.smtp.enabled ? `on · ${s.smtp.host}` : 'off · logins shared by hand',
      level: s.smtp.enabled ? 'ok' : 'warn',
    },
  ];
}

export async function listBackups(caller: Caller): Promise<Backup[]> {
  requireExec(caller);
  return runHelperJson<Backup[]>({ cmd: 'list-backups', actor: caller.login });
}

/** "Today, 03:00" / "Thu 10 Dec, 03:00" (canvas: Nightly backups). */
export function backupLabel(b: Backup, now = new Date()): string {
  const when = new Date(b.created_at);
  const label = dayAndTime(when);
  return istDate(when) === istDate(now) ? `Today, ${label.split(', ')[1]}` : label;
}

export async function backupNow(caller: Caller) {
  requireExec(caller);
  await runHelper({ cmd: 'backup', actor: caller.login });
  await audit(caller.login, 'backup');
  return { message: 'Backup started. It takes a few minutes; this list updates when it is done.' };
}

/** Roll the whole portal back. The person must type the backup's date to confirm. */
export async function restoreBackup(caller: Caller, body: Record<string, unknown>) {
  requireExec(caller);
  const stamp = str(body.stamp);
  const confirm = str(body.confirm).trim();
  if (!/^\d{4}-\d{2}-\d{2}(_\d{4})?$/.test(stamp))
    throw new ValidationError('Choose a backup from the list.');
  if (confirm !== stamp.slice(0, 10)) {
    throw new ValidationError(`Type ${stamp.slice(0, 10)} to confirm. Nothing changed.`, {
      confirm: 'Does not match.',
    });
  }
  const backups = await listBackups(caller);
  if (!backups.some((b) => b.stamp === stamp))
    throw new ValidationError('That backup is no longer on the server.');
  await audit(caller.login, 'restore-backup', stamp);
  const result = await runHelper({ cmd: 'restore-backup', args: [stamp], actor: caller.login });
  return {
    unit: result.stdout.trim(),
    message:
      'Restore started. The portal is unavailable for a few minutes and then comes back as it was on that night.',
  };
}
