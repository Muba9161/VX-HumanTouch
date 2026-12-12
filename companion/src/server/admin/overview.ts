import { requireExec, type Caller } from '@/server/auth/identity';
import { botAuth } from '@/server/forgejo/client';
import { openPulls } from '@/server/forgejo/hub';
import type { ForgejoPull } from '@/server/forgejo/types';
import { ago, humanSize, istDate, istTime, plural } from '@/server/lib/format';
import { listProjects } from '@/server/projects/service';
import { listDivisionsAdmin, listEmployees, type Division, type Employee } from './employees';
import { systemStatus, type SystemStatus } from './system';

/** Admin overview (canvas: Admin overview): six tiles and a "needs attention" list. */

export type Tone = 'plain' | 'ok' | 'warn';

export interface Tile {
  label: string;
  value: string;
  note: string;
  tone: Tone;
}

export interface Alert {
  level: 'bad' | 'warn';
  text: string;
  action: string;
  href: string;
}

export interface Overview {
  tiles: Tile[];
  alerts: Alert[];
  checkedAt: Date;
}

const settle = async <T>(p: Promise<T>): Promise<T | null> => {
  try {
    return await p;
  } catch (err) {
    console.error('[overview]', err instanceof Error ? err.message : err);
    return null;
  }
};

function names(list: string[]): string {
  if (list.length <= 1) return list.join('');
  if (list.length > 3) return `${list.slice(0, 3).join(', ')} and ${list.length - 3} more`;
  return `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`;
}

export async function adminOverview(caller: Caller): Promise<Overview> {
  requireExec(caller);
  const [employees, divisions, projects, pulls, status] = await Promise.all([
    settle<Employee[]>(listEmployees(caller)),
    settle<Division[]>(listDivisionsAdmin(caller)),
    settle(listProjects()),
    settle<ForgejoPull[]>(openPulls(botAuth())),
    settle<SystemStatus | null>(systemStatus(caller)),
  ]);
  const now = Date.now();
  const tiles: Tile[] = [];
  const alerts: Alert[] = [];

  const people = (employees ?? []).filter(
    (e) => e.status !== 'Admin' || e.username !== caller.login,
  );
  const neverIn = people.filter((e) => e.status === 'Not signed in');
  tiles.push({
    label: 'Employees',
    value: employees ? String(people.length) : '–',
    note: !employees
      ? 'unavailable'
      : neverIn.length
        ? `${neverIn.length} haven’t signed in yet`
        : 'everyone has signed in',
    tone: 'plain',
  });
  if (neverIn.length) {
    alerts.push({
      level: 'warn',
      text: `${names(neverIn.map((e) => e.username))} ${neverIn.length === 1 ? 'hasn’t' : 'haven’t'} signed in since their accounts were made.`,
      action: 'Resend logins',
      href: '/admin/vorldx/employees?status=not-signed-in',
    });
  }

  const active = (divisions ?? []).filter((d) => !d.archived);
  tiles.push({
    label: 'Divisions',
    value: divisions ? String(active.length) : '–',
    note: !divisions
      ? 'unavailable'
      : `${plural(
          active.reduce((n, d) => n + d.files, 0),
          'file',
        )} in divisions/`,
    tone: 'plain',
  });

  const failing = (projects ?? []).filter(
    (p) => p.status === 'connected' && p.lastSyncStatus === 'failed',
  );
  tiles.push({
    label: 'Connected projects',
    value: projects ? String(projects.filter((p) => p.status !== 'pending').length) : '–',
    note: failing.length ? `${failing.length} needs attention` : 'all syncing',
    tone: failing.length ? 'warn' : 'plain',
  });
  for (const p of failing) {
    alerts.push({
      level: 'bad',
      text: `${p.slug} stopped syncing: ${p.lastSyncDetail || 'the last sync failed'}${p.lastOkSyncAt ? ` (last ok ${ago(p.lastOkSyncAt)})` : ''}.`,
      action: 'Send new connect code',
      href: `/admin/vorldx/projects?project=${p.slug}`,
    });
  }

  const slow = (pulls ?? []).filter(
    (pr) => now - new Date(pr.created_at).getTime() > 2 * 86_400_000,
  );
  tiles.push({
    label: 'Open pull requests',
    value: pulls ? String(pulls.length) : '–',
    note: slow.length ? `${slow.length} waiting over 2 days` : 'none waiting long',
    tone: slow.length ? 'warn' : 'plain',
  });
  for (const pr of (pulls ?? []).filter((p) => p.labels.some((l) => l.name === 'Conflict'))) {
    alerts.push({
      level: 'warn',
      text: `Pull request #${pr.number} has a conflict with main.`,
      action: 'Open PR',
      href: pr.html_url,
    });
  }

  if (status) {
    tiles.push({
      label: 'Storage used',
      value: humanSize(status.disk.used),
      note: `of ${humanSize(status.disk.total)} disk`,
      tone: 'plain',
    });
    const last = status.backups.last;
    const lastAt = last ? new Date(last.finished_at) : null;
    const stale = !status.local && (!lastAt || now - lastAt.getTime() > 26 * 3_600_000);
    tiles.push({
      label: 'Last backup',
      value: lastAt ? istTime(lastAt) : 'none',
      note: lastAt
        ? `${istDate(lastAt) === istDate() ? 'today' : ago(lastAt)} · ${humanSize(last!.size)} · ${last!.ok ? 'OK' : 'failed'}`
        : status.local
          ? 'backups run on the server'
          : 'no backup yet',
      tone: stale ? 'warn' : status.local ? 'plain' : 'ok',
    });
    if (stale)
      alerts.push({
        level: 'bad',
        text: 'The nightly backup has not run for over a day.',
        action: 'Back up now',
        href: '/admin/vorldx/system',
      });
    const cert = status.site.cert_days_left;
    if (cert !== null && cert <= 14) {
      alerts.push({
        level: 'warn',
        text: `The SSL certificate expires in ${cert} days.`,
        action: 'See system health',
        href: '/admin/vorldx/system',
      });
    }
    if (status.runner.state !== 'active' && !status.local) {
      alerts.push({
        level: 'warn',
        text: 'The automation runner is offline, so syncs and daily-log fallbacks wait.',
        action: 'Runners',
        href: '/admin/vorldx/system',
      });
    }
  } else {
    tiles.push({ label: 'Storage used', value: '–', note: 'unavailable', tone: 'plain' });
    tiles.push({ label: 'Last backup', value: '–', note: 'unavailable', tone: 'warn' });
  }

  return { tiles, alerts, checkedAt: status ? new Date(status.checked_at) : new Date() };
}
