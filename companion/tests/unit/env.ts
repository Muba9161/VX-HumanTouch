import path from 'node:path';
import { resetServerEnvCache } from '@/server/config/env';

/** A complete, fake companion environment for unit tests (no real secrets). */
export function useTestEnv(overrides: Record<string, string> = {}): void {
  Object.assign(process.env, {
    DATABASE_URL: 'postgres://test:test@127.0.0.1:5432/test',
    SESSION_SECRET: 'test-session-secret-0123456789abcdef0123456789',
    VX_PUBLIC_URL: 'https://vorldxhumantouch.com',
    FORGEJO_INTERNAL_URL: 'http://127.0.0.1:3000',
    OAUTH_CLIENT_ID: 'client',
    OAUTH_CLIENT_SECRET: 'secret',
    KNOWLEDGE_HUB_TOKEN: '0123456789abcdef0123456789abcdef01234567',
    WEBHOOK_SECRET: 'webhook-secret-0123456789',
    VX_REPO_DIR: path.resolve(import.meta.dirname, '../../..'),
    ...overrides,
  });
  resetServerEnvCache();
}
