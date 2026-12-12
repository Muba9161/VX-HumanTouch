import { bigint, boolean, index, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

/**
 * Browser sessions, made after signing in with Forgejo (OAuth2 + PKCE). The
 * cookie holds a random id; only its SHA-256 is stored. The Forgejo tokens are
 * sealed (AES-256-GCM) with a key derived from SESSION_SECRET.
 */
export const sessions = pgTable(
  'sessions',
  {
    idHash: text('id_hash').primaryKey(),
    forgejoUserId: bigint('forgejo_user_id', { mode: 'number' }).notNull(),
    username: text('username').notNull(),
    fullName: text('full_name').notNull().default(''),
    isAdmin: boolean('is_admin').notNull().default(false),
    isExec: boolean('is_exec').notNull().default(false),
    accessTokenSealed: text('access_token_sealed').notNull(),
    refreshTokenSealed: text('refresh_token_sealed'),
    accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    index('sessions_username_idx').on(t.username),
    index('sessions_expires_idx').on(t.expiresAt),
  ],
);
