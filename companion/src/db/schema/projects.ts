import { bigint, index, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { projectHost, projectStatus, syncDirection, syncStatus } from './enums';

/** Connected projects: the companion's view of _system/project-repo-map.json plus health. */
export const projects = pgTable('projects', {
  slug: text('slug').primaryKey(),
  host: projectHost('host').notNull(),
  repoUrl: text('repo_url').notNull().default(''),
  division: text('division').notNull().default(''),
  connectedBy: text('connected_by').notNull(),
  status: projectStatus('status').notNull().default('pending'),
  registrationPrNumber: integer('registration_pr_number'),
  registrationPrUrl: text('registration_pr_url'),
  secretSetup: text('secret_setup').notNull().default('none'),
  scheduler: text('scheduler').notNull().default('off'),
  files: integer('files').notNull().default(0),
  bytes: bigint('bytes', { mode: 'number' }).notNull().default(0),
  lastSyncAt: timestamp('last_sync_at', { withTimezone: true }),
  lastOkSyncAt: timestamp('last_ok_sync_at', { withTimezone: true }),
  lastSyncStatus: syncStatus('last_sync_status'),
  lastSyncDetail: text('last_sync_detail').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  disconnectedAt: timestamp('disconnected_at', { withTimezone: true }),
});

/** Every sync run in either direction, and every daily-log delivery. */
export const syncEvents = pgTable(
  'sync_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    projectSlug: text('project_slug').notNull(),
    direction: syncDirection('direction').notNull(),
    status: syncStatus('status').notNull(),
    detail: text('detail').notNull().default(''),
    prNumber: integer('pr_number'),
    prUrl: text('pr_url'),
    via: text('via').notNull().default('cli'),
    actor: text('actor').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('sync_events_project_idx').on(t.projectSlug, t.createdAt)],
);
