import { index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { reportKind } from './enums';

/**
 * Daily reports and weekly summaries delivered to
 * projects/<slug>/project-development-log/ in the hub. The file in the hub is
 * the record; this row holds what the Daily logs page and the digest show.
 */
export const logReports = pgTable(
  'log_reports',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    projectSlug: text('project_slug').notNull(),
    kind: reportKind('kind').notNull(),
    name: text('name').notNull(),
    period: text('period').notNull(),
    status: text('status').notNull(),
    commits: integer('commits').notNull().default(0),
    pullRequests: integer('pull_requests').notNull().default(0),
    people: text('people').array().notNull().default([]),
    done: text('done').notNull().default(''),
    blocked: text('blocked').notNull().default(''),
    hubPath: text('hub_path').notNull(),
    contentSha256: text('content_sha256').notNull(),
    deliveredBy: text('delivered_by').notNull(),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex('log_reports_project_name_idx').on(t.projectSlug, t.name),
    index('log_reports_period_idx').on(t.kind, t.period),
  ],
);
