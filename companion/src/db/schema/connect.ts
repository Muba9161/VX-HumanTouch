import { index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { connectCodeStatus, projectHost } from './enums';

/**
 * One-time connect codes (K7Q2-M9XP). Only the SHA-256 of the code is kept.
 * A code works once and expires 15 minutes after it is made.
 */
export const connectCodes = pgTable(
  'connect_codes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    codeHash: text('code_hash').notNull().unique(),
    forUser: text('for_user').notNull(),
    createdBy: text('created_by').notNull(),
    projectSlug: text('project_slug').notNull(),
    division: text('division').notNull().default(''),
    host: projectHost('host').notNull(),
    status: connectCodeStatus('status').notNull().default('pending'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    redeemedAt: timestamp('redeemed_at', { withTimezone: true }),
    redeemedIp: text('redeemed_ip'),
    connectedAt: timestamp('connected_at', { withTimezone: true }),
  },
  (t) => [
    index('connect_codes_project_idx').on(t.projectSlug),
    index('connect_codes_user_idx').on(t.forUser),
  ],
);
