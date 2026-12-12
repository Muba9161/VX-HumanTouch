import { spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { prepareDatabase } from './database';
import { startFakeHelper } from './fake-helper';
import { startMockForgejo } from './mock-forgejo';
import { sandbox } from './settings';

/**
 * npm run preview [-- --url https://<tunnel>] [--port 3100]
 *
 * The whole companion, clickable on this computer with no server: sign in as
 * Doc (Executive-Admin) or Meera (employee) through a stand-in Forgejo, with
 * sample projects, reports, versions and admin data. Needs TEST_DATABASE_URL
 * (a PostgreSQL admin URL); it recreates only `vorldx_companion_preview`.
 * Use --url with the address you open, e.g. a VS Code dev tunnel.
 */

function option(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

/** True when nothing is listening on the port yet. */
function portIsFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = net.createServer();
    probe.once('error', () => resolve(false));
    probe.listen(port, () => probe.close(() => resolve(true)));
  });
}

async function main(): Promise<void> {
  const url = option('url') ?? process.env.PREVIEW_URL;
  const port = option('port') ? Number(option('port')) : undefined;
  if (url && !/^https?:\/\/[^/\s]+\/?$/.test(url)) {
    throw new Error(
      `--url must be an address like https://abc123-3100.inc1.devtunnels.ms (got ${url})`,
    );
  }
  const sb = sandbox('preview', { port, publicUrl: url });
  if (!(await portIsFree(sb.port))) {
    throw new Error(
      `Port ${sb.port} is in use (is npm run dev running?). Stop it, or pick another port: npm run preview -- --port 3102`,
    );
  }

  console.log('Preparing the preview database (vorldx_companion_preview)…');
  await prepareDatabase(sb);
  const forgejo = await startMockForgejo(sb);
  const helper = await startFakeHelper(sb);

  const next = spawn('npx', ['next', 'dev', '--port', String(sb.port)], {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, ...sb.serverEnv() },
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });

  console.log(`
  VorldX Human Touch · local preview
  Open      ${sb.publicUrl}/connect${sb.publicUrl !== sb.baseUrl ? `\n  (local    ${sb.baseUrl}/connect)` : ''}
  Sign in   as Doc (Executive-Admin) or Meera (employee): no password
  Stop      Ctrl+C
`);

  const stop = () => {
    next.kill();
    forgejo.close();
    helper.close();
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  next.on('exit', (code) => {
    forgejo.close();
    helper.close();
    process.exit(code ?? 0);
  });
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
