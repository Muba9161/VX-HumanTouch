import { pgEnum } from 'drizzle-orm/pg-core';

export const projectHost = pgEnum('project_host', ['github', 'forgejo', 'folder']);
export const projectStatus = pgEnum('project_status', [
  'pending',
  'connected',
  'paused',
  'disconnected',
]);
export const connectCodeStatus = pgEnum('connect_code_status', [
  'pending',
  'redeemed',
  'connected',
  'expired',
]);
export const syncDirection = pgEnum('sync_direction', ['project-to-hub', 'hub-to-project', 'log']);
export const syncStatus = pgEnum('sync_status', ['ok', 'unchanged', 'failed', 'skipped']);
export const reportKind = pgEnum('report_kind', ['daily', 'weekly']);
