import { createConnection } from 'node:net';
import { getServerEnv } from '@/server/config/env';
import { AppError, ServiceUnavailableError } from '@/server/lib/http';

/**
 * The companion's only way to run privileged work: one JSON line to the root
 * helper on /run/vorldx/host.sock (scripts/host-helper.sh), one JSON answer
 * back. The helper keeps its own whitelist of commands and argument patterns;
 * this side decides who may ask.
 */

export type HelperCommand =
  | 'add-user'
  | 'list-users'
  | 'reset-password'
  | 'disable-user'
  | 'move-user'
  | 'make-maintainer'
  | 'add-division'
  | 'rename-division'
  | 'archive-division'
  | 'list-divisions'
  | 'list-backups'
  | 'link-project'
  | 'unlink-project'
  | 'status'
  | 'backup'
  | 'restore-backup'
  | 'mint-token';

export interface HelperRequest {
  cmd: HelperCommand;
  args?: string[];
  opts?: Record<string, string | boolean>;
  actor: string;
}

export interface HelperResult {
  ok: boolean;
  exit: number;
  stdout: string;
  stderr: string;
}

const DEFAULT_TIMEOUT_MS = 120_000;
const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;

export function callHelper(
  request: HelperRequest,
  timeoutMs = DEFAULT_TIMEOUT_MS,
): Promise<HelperResult> {
  const socketPath = getServerEnv().VX_HOST_SOCKET;
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      fn();
    };
    const socket = createConnection(socketPath);
    const timer = setTimeout(
      () =>
        finish(() =>
          reject(
            new ServiceUnavailableError(
              'The server took too long to answer. Check the result in a minute.',
            ),
          ),
        ),
      timeoutMs,
    );
    socket.on('connect', () => socket.write(`${JSON.stringify(request)}\n`));
    socket.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_RESPONSE_BYTES) {
        finish(() =>
          reject(new ServiceUnavailableError('The server helper sent too much output.')),
        );
        return;
      }
      chunks.push(chunk);
    });
    socket.on('error', (err) => {
      console.error('[host-helper] socket error:', err.message);
      finish(() =>
        reject(
          new ServiceUnavailableError(
            'Server administration is not available here (the host helper is not running).',
          ),
        ),
      );
    });
    socket.on('end', () =>
      finish(() => {
        try {
          const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8').trim()) as HelperResult;
          resolve(parsed);
        } catch {
          reject(
            new ServiceUnavailableError('The server helper gave an answer the hub could not read.'),
          );
        }
      }),
    );
  });
}

/** The last non-empty line of the helper's error output: vorldx-hub's own message. */
export function helperMessage(result: HelperResult): string {
  const lines = `${result.stderr}\n${result.stdout}`
    .split('\n')
    .map((l) => l.replace(/^[✗!→✓·\s]+/u, '').trim())
    .filter(Boolean);
  return lines.at(-1) ?? 'The command failed on the server.';
}

/** Run a command; throw its own message when it fails. */
export async function runHelper(request: HelperRequest, timeoutMs?: number): Promise<HelperResult> {
  const result = await callHelper(request, timeoutMs);
  if (!result.ok) {
    const status = result.exit === 64 ? 400 : 409;
    throw new AppError(status, 'SERVER_COMMAND_FAILED', helperMessage(result));
  }
  return result;
}

/** Run a command that answers with --json and parse it. */
export async function runHelperJson<T>(request: HelperRequest, timeoutMs?: number): Promise<T> {
  const result = await runHelper(request, timeoutMs);
  try {
    return JSON.parse(result.stdout) as T;
  } catch {
    throw new AppError(
      502,
      'SERVER_COMMAND_FAILED',
      'The server command did not answer in the expected format.',
    );
  }
}
