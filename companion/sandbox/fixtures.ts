/**
 * Sample data for the browser tests, modelled on the canvas screens: four
 * connected projects, a day of reports, one file with two versions and a
 * merged pull request.
 */

export const HUB = 'VorldX/vorldx-knowledge-hub';
export const SOP_PATH = 'divisions/operations/SOPs/2026-08-14_15-30_Travel-Claims-SOP.md';
export const OLD_SHA = '3f9c2ab0c1d2e3f405162738495a6b7c8d9e0f12';
export const NEW_SHA = '9e8d7c6b5a4f3e2d1c0b9a8f7e6d5c4b3a291807';

export const SOP_VERSIONS: Record<string, string> = {
  [OLD_SHA]:
    '## Deadline\nSubmit claims within 15 days of return.\n## Receipts\nAttach every receipt over ₹500.\n',
  [NEW_SHA]:
    '## Deadline\nSubmit claims within 10 days of return.\n## Receipts\nAttach every receipt over ₹500.\n',
};

export const USERS = {
  doc: { id: 1, login: 'doc', full_name: 'Doc', email: 'admin@vorldx.com', is_admin: true },
  meera: { id: 2, login: 'meera', full_name: 'Meera', email: 'meera@vorldx.com', is_admin: false },
} as const;

export const EMPLOYEES = [
  {
    username: 'doc',
    name: 'Doc',
    email: 'admin@vorldx.com',
    divisions: [],
    maintainer: true,
    admin: true,
    last_login: new Date().toISOString(),
    status: 'Admin',
  },
  {
    username: 'priya',
    name: 'Priya',
    email: 'priya@vorldx.com',
    divisions: ['marketing'],
    maintainer: false,
    admin: false,
    last_login: new Date(Date.now() - 2 * 3_600_000).toISOString(),
    status: 'Active',
  },
  {
    username: 'rahul',
    name: 'Rahul',
    email: 'rahul@vorldx.com',
    divisions: ['operations'],
    maintainer: true,
    admin: false,
    last_login: new Date(Date.now() - 600_000).toISOString(),
    status: 'Active',
  },
  {
    username: 'meera',
    name: 'Meera',
    email: 'meera@vorldx.com',
    divisions: ['sales'],
    maintainer: false,
    admin: false,
    last_login: new Date(Date.now() - 3_600_000).toISOString(),
    status: 'Active',
  },
  {
    username: 'anita',
    name: 'Anita',
    email: 'anita@vorldx.com',
    divisions: ['legal'],
    maintainer: false,
    admin: false,
    last_login: null,
    status: 'Not signed in',
  },
  {
    username: 'karan',
    name: 'Karan',
    email: 'karan@vorldx.com',
    divisions: ['marketing'],
    maintainer: false,
    admin: false,
    last_login: null,
    status: 'Disabled',
  },
];

export const DIVISIONS = [
  { slug: 'legal', name: 'Legal', files: 4, members: 2, archived: false },
  { slug: 'marketing', name: 'Marketing', files: 31, members: 6, archived: false },
  { slug: 'operations', name: 'Operations', files: 18, members: 5, archived: false },
  { slug: 'sales', name: 'Sales', files: 12, members: 7, archived: false },
];

export function systemStatus() {
  const now = new Date();
  return {
    checked_at: now.toISOString(),
    site: { http_status: 200, ok: true, cert_days_left: 54 },
    forgejo: {
      version: '15.0.13',
      state: 'active',
      since: new Date(now.getTime() - 21 * 86_400_000).toISOString(),
    },
    database: { forgejo: 'postgres', postgres_version: '16', size: 1_181_116_006 },
    runner: { state: 'active' },
    companion: { state: 'active' },
    disk: { total: 160 * 1024 ** 3, used: 38 * 1024 ** 3 },
    memory: { total: 8 * 1024 ** 3, used: 2.9 * 1024 ** 3 },
    smtp: { enabled: false, host: '' },
    backups: {
      count: 2,
      last: {
        file: 'vorldx-backup-2026-12-11_0300.tar.gz',
        finished_at: new Date(now.getTime() - 3_600_000).toISOString(),
        size: 2.4 * 1024 ** 3,
        ok: true,
      },
    },
  };
}

export const BACKUPS = [
  {
    file: 'vorldx-backup-2026-12-11_0300.tar.gz',
    size: 2.4 * 1024 ** 3,
    created_at: '2026-12-10T21:30:00Z',
    date: '2026-12-11',
    stamp: '2026-12-11_0300',
  },
  {
    file: 'vorldx-backup-2026-12-10_0300.tar.gz',
    size: 2.3 * 1024 ** 3,
    created_at: '2026-12-09T21:30:00Z',
    date: '2026-12-10',
    stamp: '2026-12-10_0300',
  },
];

/** The reports' day: today in India time, as the pages compute it. */
export function istToday(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}
