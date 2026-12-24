import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Pool } from 'pg';
import { bootstrap } from './bootstrap';
import { LOCAL, loadState, run, saveState } from './forgejo';
import { startLocalHelper } from './helper';

/**
 * npm run dev:local [-- --url https://<tunnel>] [--port 3100]
 *
 * The whole portal on this computer with nothing made up: a real Forgejo in
 * Docker (branded, with the real starting content from seeds/), the local
 * helper for the admin console, and the companion in development mode. People
 * open the companion's address; Forgejo's own pages are handed through, as
 * nginx does on the server. --url is the address you open (a VS Code dev
 * tunnel); sign-in returns there.
 */

function option(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

/** companion/.env.local as KEY=VALUE pairs, and a way to set some of them. */
function readEnvFile(): Map<string, string> {
  const out = new Map<string, string>();
  for (const line of readFileSync(LOCAL.envFile, 'utf8').split(/\r?\n/)) {
    const m = /^([A-Z_][A-Z0-9_]*)=(.*)$/.exec(line);
    if (m) out.set(m[1], m[2]);
  }
  return out;
}

function writeEnvValues(values: Record<string, string>): void {
  const lines = readFileSync(LOCAL.envFile, 'utf8').split(/\r?\n/);
  const pending = new Map(Object.entries(values));
  const next = lines.map((line) => {
    const key = /^([A-Z_][A-Z0-9_]*)=/.exec(line)?.[1];
    if (key && pending.has(key)) {
      const value = pending.get(key)!;
      pending.delete(key);
      return `${key}=${value}`;
    }
    return line;
  });
  for (const [key, value] of pending) next.push(`${key}=${value}`);
  writeFileSync(LOCAL.envFile, next.join('\n').replace(/\n*$/, '\n'), { mode: 0o600 });
}

function portIsFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = net.createServer();
    probe.once('error', () => resolve(false));
    probe.listen(port, () => probe.close(() => resolve(true)));
  });
}

async function waitForForgejo(): Promise<void> {
  for (let i = 0; i < 120; i++) {
    try {
      if ((await fetch(`${LOCAL.forgejoUrl}/api/healthz`)).ok) return;
    } catch {
      // still starting
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(
    'Forgejo did not start within two minutes. See: docker logs vorldx-human-touch-dev-forgejo',
  );
}

async function main(): Promise<void> {
  const port = Number(option('port') ?? 3100);
  // The address people open: --url, else the one given last time, else localhost.
  const saved = loadState().publicUrl;
  const explicit = option('url')?.replace(/\/$/, '');
  const publicUrl = explicit ?? (option('port') ? undefined : saved) ?? `http://localhost:${port}`;
  if (!/^https?:\/\/[^/\s]+$/.test(publicUrl))
    throw new Error(
      `--url must look like https://abc123-3100.inc1.devtunnels.ms (got ${publicUrl})`,
    );

  try {
    await run('docker', ['info', '--format', '{{.ServerVersion}}']);
  } catch {
    throw new Error('Docker is not running. Start Docker Desktop, then run this again.');
  }
  if (!(await portIsFree(port)))
    throw new Error(
      `Port ${port} is in use (is npm run dev running?). Stop it, or use --port 3102.`,
    );

  // Settings: start from .env.example the first time, with fresh secrets.
  if (!existsSync(LOCAL.envFile)) {
    copyFileSync(path.join(LOCAL.repoDir, '.env.example'), LOCAL.envFile);
    writeEnvValues({
      SESSION_SECRET: randomBytes(32).toString('hex'),
      WEBHOOK_SECRET: randomBytes(24).toString('hex'),
    });
    console.log(
      'Created companion/.env.local: set DATABASE_URL in it (see README), then run this again.',
    );
    process.exit(1);
  }
  const env = readEnvFile();
  const webhookSecret = env.get('WEBHOOK_SECRET') ?? '';
  if (webhookSecret.length < 16)
    throw new Error('Set WEBHOOK_SECRET (16+ characters) in companion/.env.local.');

  console.log('Starting Forgejo in Docker (first time: downloads the image)…');
  await run(
    'docker',
    ['compose', '-f', LOCAL.compose, '--profile', 'local', 'up', '-d', '--quiet-pull'],
    {
      ...process.env,
      VX_PUBLIC_URL: publicUrl,
      VX_PUBLIC_HOST: new URL(publicUrl).hostname,
      VX_COOKIE_SECURE: String(publicUrl.startsWith('https://')),
    },
  );
  await waitForForgejo();

  console.log('Setting up accounts, teams and the Knowledge Hub…');
  const { state, newAdminPassword } = await bootstrap(loadState(), publicUrl, webhookSecret, port);
  // Remember an address given with --url, so the next plain `npm run dev:local` uses it too.
  if (explicit) saveState({ ...state, publicUrl: explicit });
  writeEnvValues({
    VX_PUBLIC_URL: publicUrl,
    FORGEJO_INTERNAL_URL: LOCAL.forgejoUrl,
    OAUTH_CLIENT_ID: state.oauthClientId!,
    OAUTH_CLIENT_SECRET: state.oauthClientSecret!,
    KNOWLEDGE_HUB_TOKEN: state.botToken!,
    VX_HOST_SOCKET: LOCAL.helperSocket,
    VX_REPO_DIR: '..',
  });

  console.log('Applying database migrations…');
  const pool = new Pool({ connectionString: readEnvFile().get('DATABASE_URL') ?? '' });
  try {
    await migrate(drizzle(pool), { migrationsFolder: path.resolve(__dirname, '../drizzle') });
  } catch (err) {
    throw new Error(
      `Database migrations failed (check DATABASE_URL in companion/.env.local): ${err instanceof Error ? err.message : err}`,
    );
  } finally {
    await pool.end();
  }

  const helper = await startLocalHelper(state.adminToken!);
  const next = spawn('npx', ['next', 'dev', '--port', String(port)], {
    cwd: path.resolve(__dirname, '..'),
    env: {
      ...process.env,
      FORGEJO_INTERNAL_URL: LOCAL.forgejoUrl,
      VX_PUBLIC_URL: publicUrl,
      VX_HOST_SOCKET: LOCAL.helperSocket,
    },
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });

  console.log(`
  VorldX Human Touch · local
  Open      ${publicUrl}${explicit ? '' : '   (another address: --url https://…)'}
  Sign in   ${LOCAL.admin.user} / ${state.adminPassword ?? '(see companion/local/.state.json)'}${newAdminPassword ? '   ← new: keep it' : ''}
  Forgejo   runs in Docker and keeps its data; stop it with
            docker compose -f companion/local/compose.yaml --profile local down
  Stop      Ctrl+C
`);

  const stop = () => {
    next.kill();
    helper.close();
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  next.on('exit', (code) => {
    helper.close();
    process.exit(code ?? 0);
  });
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
