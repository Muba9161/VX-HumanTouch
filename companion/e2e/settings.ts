import os from 'node:os';
import path from 'node:path';

/**
 * Shared settings for the browser tests: ports, the test database derived
 * from TEST_DATABASE_URL, and the environment the companion is started with.
 * Nothing here is a real secret.
 */
const port = Number(process.env.E2E_PORT ?? 3101);
const forgejoPort = Number(process.env.E2E_FORGEJO_PORT ?? 3998);
const sessionSecret = 'e2e-session-secret-not-a-real-secret-0123456789';
const botToken = 'e2e-bot-token-0123456789';
const helperSocket =
  process.platform === 'win32'
    ? `\\\\.\\pipe\\vorldx-e2e-helper-${port}`
    : path.join(os.tmpdir(), `vorldx-e2e-helper-${port}.sock`);

function adminUrl(): URL {
  const raw = process.env.TEST_DATABASE_URL;
  if (!raw) {
    throw new Error(
      'Set TEST_DATABASE_URL to a PostgreSQL admin URL, e.g. postgresql://postgres:<password>@127.0.0.1:5432/postgres',
    );
  }
  return new URL(raw);
}

/** The test database: same server as TEST_DATABASE_URL, its own database. */
function databaseUrl(): string {
  const url = adminUrl();
  url.pathname = '/vorldx_companion_e2e';
  return url.toString();
}

export const E2E = {
  port,
  baseUrl: `http://localhost:${port}`,
  forgejoPort,
  helperSocket,
  sessionSecret,
  databaseName: 'vorldx_companion_e2e',
  adminUrl,
  databaseUrl,
  /** Session cookie values for the two signed-in people the tests use. */
  cookies: {
    exec: 'e2e0'.repeat(16),
    employee: 'e2e1'.repeat(16),
  },
  tokens: { exec: 'e2e-token-doc-0123456789', employee: 'e2e-token-meera-0123456789' },
  botToken,
  serverEnv(): Record<string, string> {
    return {
      NODE_ENV: 'development',
      DATABASE_URL: databaseUrl(),
      SESSION_SECRET: sessionSecret,
      VX_PUBLIC_URL: `http://localhost:${port}`,
      FORGEJO_INTERNAL_URL: `http://127.0.0.1:${forgejoPort}`,
      OAUTH_CLIENT_ID: 'e2e-client',
      OAUTH_CLIENT_SECRET: 'e2e-client-secret',
      KNOWLEDGE_HUB_TOKEN: botToken,
      WEBHOOK_SECRET: 'e2e-webhook-secret-0123456789',
      VX_REPO_DIR: path.resolve(__dirname, '../..'),
      VX_DATA_DIR: path.join(os.tmpdir(), `vorldx-e2e-data-${port}`),
      VX_HOST_SOCKET: helperSocket,
      NEXT_TELEMETRY_DISABLED: '1',
    };
  },
};
