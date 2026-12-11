/**
 * Reading a daily report or weekly summary written by `vorldx log`:
 *
 *   ---
 *   project: crm-app
 *   date: 2026-12-11            (or week: 2026-W50)
 *   status: On track            (On track | Blocked | Quiet day)
 *   commits: 6
 *   pull_requests: 2
 *   people: [meera, omar, priya]
 *   ---
 *   # crm-app · Friday 11 Dec 2026
 *   Written at 19:00 by vorldx log · 6 commits · 2 pull requests · 3 people
 *   ## Done today | ## Done this week
 *   ## In progress
 *   ## Blocked or risky
 *   ## Next
 */

export const REPORT_STATUSES = ['On track', 'Blocked', 'Quiet day'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export interface ParsedReport {
  project: string;
  kind: 'daily' | 'weekly';
  period: string;
  status: ReportStatus;
  commits: number;
  pullRequests: number;
  people: string[];
  done: string[];
  inProgress: string[];
  blocked: string[];
  next: string[];
}

export const DAILY_NAME = /^(\d{4}-\d{2}-\d{2})_Daily-Report\.md$/;
export const WEEKLY_NAME = /^weekly\/(\d{4}-W\d{2})_Weekly-Summary\.md$/;

const EMPTY_BULLET = /^nothing (recorded|reported|noted)\.?$/i;

function frontMatter(text: string): { fields: Record<string, string>; body: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (!m) return { fields: {}, body: text };
  const fields: Record<string, string> = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([a-z_]+):\s*(.*)$/.exec(line.trim());
    if (kv) fields[kv[1]] = kv[2].trim().replace(/^["']|["']$/g, '');
  }
  return { fields, body: text.slice(m[0].length) };
}

function sections(body: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  let current: string[] | null = null;
  for (const line of body.split(/\r?\n/)) {
    const heading = /^##\s+(.+?)\s*$/.exec(line);
    if (heading) {
      current = [];
      out.set(heading[1].toLowerCase(), current);
      continue;
    }
    const bullet = /^\s*[-*•]\s+(.+?)\s*$/.exec(line);
    if (current && bullet && !EMPTY_BULLET.test(bullet[1])) current.push(bullet[1]);
  }
  return out;
}

function count(value: string | undefined): number {
  const n = Number.parseInt(value ?? '', 10);
  return Number.isFinite(n) && n >= 0 ? Math.min(n, 1_000_000) : 0;
}

/** Parse a report delivered as `name` (relative to project-development-log/). Null if the name is not a report. */
export function parseReport(name: string, text: string, project: string): ParsedReport | null {
  const daily = DAILY_NAME.exec(name);
  const weekly = WEEKLY_NAME.exec(name);
  if (!daily && !weekly) return null;
  const { fields, body } = frontMatter(text);
  const parts = sections(body);
  const status = (REPORT_STATUSES as readonly string[]).includes(fields.status ?? '')
    ? (fields.status as ReportStatus)
    : 'On track';
  const people = (fields.people ?? '')
    .replace(/^\[|\]$/g, '')
    .split(',')
    .map((p) => p.trim().replace(/^["']|["']$/g, ''))
    .filter((p) => /^[A-Za-z0-9._-]{1,40}$/.test(p));
  return {
    project,
    kind: daily ? 'daily' : 'weekly',
    period: daily ? daily[1] : weekly![1],
    status,
    commits: count(fields.commits),
    pullRequests: count(fields.pull_requests),
    people: [...new Set(people)].slice(0, 50),
    done: parts.get('done today') ?? parts.get('done this week') ?? [],
    inProgress: parts.get('in progress') ?? [],
    blocked: parts.get('blocked or risky') ?? [],
    next: parts.get('next') ?? [],
  };
}

/** One line for a card or the digest: the first few points, "; "-joined, with a full stop. */
export function summarise(points: string[], max = 3): string {
  const cleaned = points
    .slice(0, max)
    .map((p) => p.replace(/\s*\([A-Za-z0-9._, -]+\)$/, '').replace(/[.;]+$/, ''));
  if (!cleaned.length) return '';
  const text = cleaned.join('; ');
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
}
