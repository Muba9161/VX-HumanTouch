import os from 'node:os';
import path from 'node:path';

/**
 * The sandbox: the companion with a stand-in Forgejo, a fake root helper and
 * a seeded database of its own, for the browser tests (`e2e`) and for trying
 * the portal locally (`preview`). Each profile has its own ports, database and
 * build folder, so both can run beside `npm run dev`. Nothing here is a real
 * secret.
 */

export type Profile = 'e2e' | 'preview';

const PROFILES: Record<
  Profile,
  { port: number; forgejoPort: number; database: string; distDir: string }
> = {
  e2e: { port: 3101, forgejoPort: 3998, database: 'vorldx_companion_e2e', distDir: '.next-e2e' },
  preview: {
    port: 3100,
    forgejoPort: 3997,
    database: 'vorldx_companion_preview',
    distDir: '.next-preview',
  },
};

export interface SandboxOptions {
  port?: number;
  /** The address people open, e.g. a VS Code dev tunnel. Defaults to http://localhost:<port>. */
  publicUrl?: string;
}

export type Sandbox = ReturnType<typeof sandbox>;

export function sandbox(profile: Profile, options: SandboxOptions = {}) {
  const base = PROFILES[profile];
  const port = options.port ?? base.port;
  const baseUrl = `http://localhost:${port}`;
  const publicUrl = (options.publicUrl ?? baseUrl).replace(/\/$/, '');
  const sessionSecret = `${profile}-session-secret-not-a-real-secret-0123456789`;
  const botToken = `${profile}-bot-token-0123456789`;
  const helperSocket =
    process.platform === 'win32'
      ? `\\\\.\\pipe\\vorldx-${profile}-helper-${port}`
      : path.join(os.tmpdir(), `vorldx-${profile}-helper-${port}.sock`);

  function adminUrl(): URL {
    const raw = process.env.TEST_DATABASE_URL;
    if (!raw) {
      throw new Error(
        'Set TEST_DATABASE_URL to a PostgreSQL admin URL, e.g. postgresql://postgres:<password>@127.0.0.1:5432/postgres',
      );
    }
    return new URL(raw);
  }

  /** Same server as TEST_DATABASE_URL, a database of its own. */
  function databaseUrl(): string {
    const url = adminUrl();
    url.pathname = `/${base.database}`;
    return url.toString();
  }

  return {
    profile,
    port,
    baseUrl,
    publicUrl,
    forgejoPort: base.forgejoPort,
    helperSocket,
    sessionSecret,
    botToken,
    databaseName: base.database,
    distDir: base.distDir,
    adminUrl,
    databaseUrl,
    /** Session cookie values for the two seeded, already signed-in people (browser tests). */
    cookies: { exec: 'e2e0'.repeat(16), employee: 'e2e1'.repeat(16) },
    tokens: {
      exec: `${profile}-token-doc-0123456789`,
      employee: `${profile}-token-meera-0123456789`,
    },
    /** The environment the companion is started with. */
    serverEnv(): Record<string, string> {
      return {
        NODE_ENV: 'development',
        NEXT_DIST_DIR: base.distDir,
        DATABASE_URL: databaseUrl(),
        SESSION_SECRET: sessionSecret,
        VX_PUBLIC_URL: publicUrl,
        FORGEJO_INTERNAL_URL: `http://127.0.0.1:${base.forgejoPort}`,
        OAUTH_CLIENT_ID: `${profile}-client`,
        OAUTH_CLIENT_SECRET: `${profile}-client-secret`,
        KNOWLEDGE_HUB_TOKEN: botToken,
        WEBHOOK_SECRET: `${profile}-webhook-secret-0123456789`,
        VX_REPO_DIR: path.resolve(__dirname, '../..'),
        VX_DATA_DIR: path.join(os.tmpdir(), `vorldx-${profile}-data-${port}`),
        VX_HOST_SOCKET: helperSocket,
        NEXT_TELEMETRY_DISABLED: '1',
      };
    },
  };
}

/** The browser tests' sandbox. */
export const E2E = sandbox('e2e');
