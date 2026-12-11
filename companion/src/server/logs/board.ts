import { getServerEnv } from '@/server/config/env';
import { dateFromIst, isoWeek, longDay, plural, shortDay, workWeek } from '@/server/lib/format';
import { listProjects, type ProjectRow } from '@/server/projects/service';
import { summarise } from './report';
import { reportsFor, reportWebUrl, type LogReportRow } from './service';

/**
 * The Daily logs page and the 19:05 digest (canvas: Daily logs in the hub,
 * Daily digest on phone): one card per connected project for a day or a week.
 */

export type CardState = 'On track' | 'Blocked' | 'Quiet day' | 'No report';

export interface LogCard {
  project: string;
  state: CardState;
  meta: string;
  done: string;
  blocked: string;
  url: string | null;
}

export interface LogBoard {
  period: 'day' | 'week';
  day: string;
  heading: string;
  reported: number;
  counts: { onTrack: number; blocked: number; noReport: number };
  cards: LogCard[];
  /** Week view only: all projects together. */
  total: LogCard | null;
}

function lines(text: string): string[] {
  return text ? text.split('\n').filter(Boolean) : [];
}

function meta(p: ProjectRow, commits: number, prs: number, people: string[]): string {
  if (p.host === 'folder' && commits === 0)
    return [people.join(', ') || p.connectedBy, 'folder, not in Git'].join(' · ');
  const parts = [plural(commits, 'commit')];
  if (prs) parts.push(plural(prs, 'PR'));
  if (people.length) parts.push(people.join(', '));
  return parts.join(' · ');
}

function noReport(p: ProjectRow): LogCard {
  const stopped = p.lastSyncStatus === 'failed' && p.lastOkSyncAt;
  return {
    project: p.slug,
    state: 'No report',
    meta: stopped
      ? `sync stopped since ${shortDay(p.lastOkSyncAt!)}`
      : p.status === 'paused'
        ? 'sync paused'
        : 'no report received',
    done: stopped ? "No report received. The project's sync is failing." : 'No report received.',
    blocked: '',
    url: null,
  };
}

function fromReport(p: ProjectRow, r: LogReportRow): LogCard {
  return {
    project: p.slug,
    state: r.status as CardState,
    meta: meta(p, r.commits, r.pullRequests, r.people),
    done: summarise(lines(r.done)) || 'Nothing recorded.',
    blocked: summarise(lines(r.blocked), 2),
    url: reportWebUrl(r.hubPath),
  };
}

/** A week without a weekly summary: the week's daily reports added up. */
function fromDailies(p: ProjectRow, daily: LogReportRow[]): LogCard {
  const sorted = [...daily].sort((a, b) => a.period.localeCompare(b.period));
  const latest = sorted.at(-1)!;
  const people = [...new Set(sorted.flatMap((r) => r.people))];
  const commits = sorted.reduce((n, r) => n + r.commits, 0);
  const prs = sorted.reduce((n, r) => n + r.pullRequests, 0);
  return {
    project: p.slug,
    state: latest.status as CardState,
    meta: `${plural(sorted.length, 'daily report')} · ${meta(p, commits, prs, people)}`,
    done: summarise(sorted.flatMap((r) => lines(r.done)).reverse()) || 'Nothing recorded.',
    blocked: summarise(lines(latest.blocked), 2),
    url: reportWebUrl(latest.hubPath),
  };
}

function tally(cards: LogCard[]) {
  return {
    onTrack: cards.filter((c) => c.state === 'On track' || c.state === 'Quiet day').length,
    blocked: cards.filter((c) => c.state === 'Blocked').length,
    noReport: cards.filter((c) => c.state === 'No report').length,
  };
}

/** Cards for one day (YYYY-MM-DD, India time) or the work week containing it. */
export async function logBoard(period: 'day' | 'week', day: string): Promise<LogBoard> {
  const all = await listProjects();
  const live = all.filter((p) => p.status !== 'pending');
  const label = longDay(dateFromIst(day));

  if (period === 'day') {
    const reports = await reportsFor('daily', [day]);
    const cards = live.map((p) => {
      const r = reports.find((x) => x.projectSlug === p.slug);
      return r ? fromReport(p, r) : noReport(p);
    });
    const reported = cards.filter((c) => c.state !== 'No report').length;
    return {
      period,
      day,
      heading: `${label} · ${plural(reported, 'project')} reported`,
      reported,
      counts: tally(cards),
      cards: sortCards(cards),
      total: null,
    };
  }

  const days = workWeek(day);
  const week = isoWeek(day);
  const [weekly, daily] = await Promise.all([
    reportsFor('weekly', [week]),
    reportsFor('daily', days),
  ]);
  const cards = live.map((p) => {
    const summary = weekly.find((r) => r.projectSlug === p.slug);
    if (summary) return fromReport(p, summary);
    const mine = daily.filter((r) => r.projectSlug === p.slug);
    return mine.length ? fromDailies(p, mine) : noReport(p);
  });
  const reported = cards.filter((c) => c.state !== 'No report').length;
  const commits = daily.reduce((n, r) => n + r.commits, 0);
  const prs = daily.reduce((n, r) => n + r.pullRequests, 0);
  const counts = tally(cards);
  const first = shortDay(dateFromIst(days[0]));
  const last = shortDay(dateFromIst(days[4]));
  return {
    period,
    day,
    heading: `Week ${week.slice(6)} · ${first} – ${last} · ${plural(reported, 'project')} reported`,
    reported,
    counts,
    cards: sortCards(cards),
    total: {
      project: 'All projects this week',
      state: counts.blocked ? 'Blocked' : 'On track',
      meta: `Mon–Fri · ${plural(commits, 'commit')} · ${plural(prs, 'PR')}`,
      done:
        weekly.length > 0
          ? `${plural(weekly.length, 'weekly summary', 'weekly summaries')} ready to share with leadership.`
          : `${plural(reported, 'project')} reported this week; weekly summaries arrive on Friday.`,
      blocked: counts.blocked ? `${plural(counts.blocked, 'project')} blocked.` : '',
      url: null,
    },
  };
}

const ORDER: Record<CardState, number> = {
  Blocked: 0,
  'On track': 1,
  'Quiet day': 2,
  'No report': 3,
};

function sortCards(cards: LogCard[]): LogCard[] {
  return [...cards].sort(
    (a, b) => ORDER[a.state] - ORDER[b.state] || a.project.localeCompare(b.project),
  );
}

/** One line per project for the digest (canvas: "Loyalty points shipped. Blocked on finance for the ₹ rate."). */
export function digestLine(card: LogCard): string {
  if (card.state === 'No report')
    return card.meta.startsWith('sync stopped') ? 'No report: sync stopped.' : 'No report.';
  const done = card.done === 'Nothing recorded.' ? '' : card.done;
  const blocked = card.blocked
    ? `Blocked: ${card.blocked.charAt(0).toLowerCase()}${card.blocked.slice(1)}`
    : '';
  return (
    [done, blocked].filter(Boolean).join(' ') ||
    (card.state === 'Quiet day' ? 'Quiet day.' : 'On track.')
  );
}

/** The digest as plain text (vorldx-hub daily-digest, the 19:05 mail). */
export function digestText(board: LogBoard): string {
  const url = `${getServerEnv().VX_PUBLIC_URL.replace(/\/$/, '')}/vorldx/logs${board.period === 'week' ? '?view=week' : ''}`;
  const out = [
    board.period === 'week' ? 'VorldX weekly digest' : 'VorldX daily digest · 19:05',
    board.period === 'week'
      ? board.heading.split(' · ').slice(0, 2).join(' · ')
      : longDay(dateFromIst(board.day)),
    `${board.counts.onTrack} on track · ${board.counts.blocked} blocked · ${board.counts.noReport} no report`,
    '',
    ...board.cards.map(
      (c) =>
        `${c.state === 'Blocked' ? '●' : c.state === 'No report' ? '○' : '✓'} ${c.project}: ${digestLine(c)}`,
    ),
    '',
    `Open all reports: ${url}`,
  ];
  return `${out.join('\n')}\n`;
}
