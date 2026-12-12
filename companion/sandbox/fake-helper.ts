import { rmSync } from 'node:fs';
import net from 'node:net';
import { BACKUPS, DIVISIONS, EMPLOYEES, systemStatus } from './fixtures';
import type { Sandbox } from './settings';

/**
 * Plays scripts/host-helper.sh for the admin console: one JSON request line
 * in, one JSON answer out, with fixture data instead of vorldx-hub.
 */
type Request = { cmd: string; args?: string[]; opts?: Record<string, unknown> };

function answer(req: Request) {
  const ok = (stdout: unknown) => ({
    ok: true,
    exit: 0,
    stdout: typeof stdout === 'string' ? stdout : JSON.stringify(stdout),
    stderr: '',
  });
  switch (req.cmd) {
    case 'list-users':
      return ok(EMPLOYEES);
    case 'list-divisions':
      return ok(DIVISIONS);
    case 'status':
      return ok(systemStatus());
    case 'list-backups':
      return ok(BACKUPS);
    case 'backup':
      return ok('started');
    case 'add-user': {
      const [username, email, division = ''] = req.args ?? [];
      return ok({ username, email, division, created: true, password: 'Tmp-Ab3d-Ef6h-Jk9m' });
    }
    case 'reset-password':
      return ok({ username: req.args?.[0], password: 'Tmp-Zx2c-Vb4n-Mq7w' });
    case 'make-maintainer':
    case 'move-user':
    case 'disable-user':
      return ok('');
    default:
      return { ok: false, exit: 64, stdout: '', stderr: `Unknown command: ${req.cmd}` };
  }
}

export function startFakeHelper(sb: Sandbox): Promise<net.Server> {
  if (process.platform !== 'win32') rmSync(sb.helperSocket, { force: true });
  const server = net.createServer((socket) => {
    let buffer = '';
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      const end = buffer.indexOf('\n');
      if (end < 0) return;
      let reply;
      try {
        reply = answer(JSON.parse(buffer.slice(0, end)) as Request);
      } catch {
        reply = { ok: false, exit: 64, stdout: '', stderr: 'Malformed request.' };
      }
      socket.end(`${JSON.stringify(reply)}\n`);
    });
  });
  return new Promise((resolve) => server.listen(sb.helperSocket, () => resolve(server)));
}
