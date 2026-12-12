import path from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Client, Pool } from 'pg';
import { deriveKey, seal, sha256Hex } from '../src/server/lib/crypto';
import { startFakeHelper } from './fake-helper';
import { istToday, USERS } from './fixtures';
import { startMockForgejo } from './mock-forgejo';
import { E2E } from './settings';

/**
 * Before the browser tests: a fresh vorldx_companion_e2e database with the
 * committed migrations and sample data, two signed-in sessions, the stand-in
 * Forgejo and the fake root helper. Returns the teardown.
 */
async function recreateDatabase(): Promise<void> {
  const admin = new Client({ connectionString: E2E.adminUrl().toString() });
  await admin.connect();
  try {
    await admin.query(`DROP DATABASE IF EXISTS ${E2E.databaseName} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${E2E.databaseName}`);
  } finally {
    await admin.end();
  }
}

const ago = (ms: number) => new Date(Date.now() - ms);
const MIN = 60_000;
const DAY = 86_400_000;

async function seed(pool: Pool): Promise<void> {
  const key = deriveKey(E2E.sessionSecret, 'session-tokens');
  const expires = new Date(Date.now() + DAY);
  const sessions = [
    { cookie: E2E.cookies.exec, user: USERS.doc, token: E2E.tokens.exec, exec: true },
    { cookie: E2E.cookies.employee, user: USERS.meera, token: E2E.tokens.employee, exec: false },
  ];
  for (const s of sessions) {
    await pool.query(
      `INSERT INTO sessions (id_hash, forgejo_user_id, username, full_name, is_admin, is_exec, access_token_sealed, access_token_expires_at, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $8)`,
      [
        sha256Hex(s.cookie),
        s.user.id,
        s.user.login,
        s.user.full_name,
        s.user.is_admin,
        s.exec,
        seal(key, s.token),
        expires,
      ],
    );
  }

  const projects: [
    string,
    string,
    string,
    string,
    string,
    string,
    number,
    number,
    Date | null,
    Date | null,
    string | null,
    string,
  ][] = [
    [
      'crm-app',
      'github',
      'https://github.com/vorldx/crm-app',
      'sales',
      'meera',
      'connected',
      14,
      212 * 1024 ** 2,
      ago(2 * MIN),
      ago(2 * MIN),
      'ok',
      '3 changed file(s) · PR #63',
    ],
    [
      'field-app',
      'forgejo',
      `${E2E.baseUrl}/VorldX/field-app`,
      'operations',
      'meera',
      'connected',
      9,
      40 * 1024 ** 2,
      ago(60 * MIN),
      ago(60 * MIN),
      'ok',
      '',
    ],
    [
      'brand-campaign-2027',
      'folder',
      '',
      'marketing',
      'priya',
      'connected',
      31,
      Math.round(1.4 * 1024 ** 3),
      ago(DAY),
      ago(DAY),
      'unchanged',
      '',
    ],
    [
      'billing-api',
      'github',
      'https://github.com/vorldx/billing-api',
      'finance',
      'omar',
      'connected',
      2,
      1024 ** 2,
      ago(60 * MIN),
      ago(3 * DAY),
      'failed',
      '401 token expired',
    ],
  ];
  for (const p of projects) {
    await pool.query(
      `INSERT INTO projects (slug, host, repo_url, division, connected_by, status, files, bytes, last_sync_at, last_ok_sync_at, last_sync_status, last_sync_detail)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      p,
    );
  }

  const events: [string, string, string, string, Date][] = [
    ['billing-api', 'project-to-hub', 'failed', '401 token expired', ago(60 * MIN)],
    ['billing-api', 'project-to-hub', 'failed', '401 token expired', ago(DAY)],
    ['billing-api', 'project-to-hub', 'ok', '2 changed file(s) · PR #52', ago(3 * DAY)],
    ['crm-app', 'project-to-hub', 'ok', '3 changed file(s) · PR #63', ago(2 * MIN)],
  ];
  for (const e of events) {
    await pool.query(
      `INSERT INTO sync_events (project_slug, direction, status, detail, created_at) VALUES ($1, $2, $3, $4, $5)`,
      e,
    );
  }

  const today = istToday();
  const reports: [string, string, number, number, string[], string, string][] = [
    [
      'crm-app',
      'On track',
      6,
      2,
      ['meera', 'omar', 'priya'],
      'Loyalty points shipped (meera)\nCheckout rounding fixed (omar)\nDemo video added',
      'Waiting on finance for the points-to-₹ rate',
    ],
    [
      'field-app',
      'On track',
      4,
      0,
      ['meera'],
      'Urgent-first sorting done\nManager alert in testing',
      '',
    ],
    [
      'brand-campaign-2027',
      'Blocked',
      0,
      0,
      ['priya'],
      '14 new social assets uploaded',
      'Agency has not sent the final logo files',
    ],
  ];
  for (const [slug, status, commits, prs, people, done, blocked] of reports) {
    const name = `${today}_Daily-Report.md`;
    await pool.query(
      `INSERT INTO log_reports (project_slug, kind, name, period, status, commits, pull_requests, people, done, blocked, hub_path, content_sha256, delivered_by)
       VALUES ($1, 'daily', $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'vorldx-sync-bot')`,
      [
        slug,
        name,
        today,
        status,
        commits,
        prs,
        people,
        done,
        blocked,
        `projects/${slug}/project-development-log/${name}`,
        sha256Hex(`${slug}${today}`),
      ],
    );
  }
}

export default async function globalSetup(): Promise<() => Promise<void>> {
  await recreateDatabase();
  const pool = new Pool({ connectionString: E2E.databaseUrl() });
  try {
    await migrate(drizzle(pool), {
      migrationsFolder: path.resolve(__dirname, '../drizzle'),
    });
    await seed(pool);
  } finally {
    await pool.end();
  }
  const forgejo = await startMockForgejo();
  const helper = await startFakeHelper();
  return async () => {
    await new Promise((resolve) => forgejo.close(resolve));
    await new Promise((resolve) => helper.close(resolve));
  };
}
