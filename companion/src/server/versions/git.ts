import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { getServerEnv } from '@/server/config/env';
import type { ForgejoAuth } from '@/server/forgejo/client';
import { AppError } from '@/server/lib/http';

/**
 * Git plumbing for restores and undos, in bare copies of the repositories
 * under /var/lib/vorldx/git. Working with trees and blobs (never checkouts)
 * keeps Git LFS files as the pointers they are, so an old deck or video comes
 * back exactly, without downloading it. Every fetch and push uses the caller's
 * own token, so Forgejo applies their permissions.
 */

export class GitError extends Error {
  constructor(
    readonly code: number,
    readonly stderr: string,
    readonly stdout: string,
  ) {
    super(`git exited ${code}: ${stderr.trim().split('\n').at(-1) ?? ''}`);
    this.name = 'GitError';
  }
}

export interface GitOptions {
  cwd: string;
  auth?: ForgejoAuth;
  env?: Record<string, string>;
  input?: string;
  /** Exit codes that are answers, not failures (git merge-tree uses 1 for conflicts). */
  okCodes?: number[];
}

export function git(
  args: string[],
  options: GitOptions,
): Promise<{ code: number; stdout: string; stderr: string }> {
  const auth = options.auth;
  const env: NodeJS.ProcessEnv = {
    NODE_ENV: process.env.NODE_ENV,
    PATH: process.env.PATH ?? '/usr/bin:/bin',
    HOME: options.cwd,
    LC_ALL: 'C',
    GIT_TERMINAL_PROMPT: '0',
    GIT_CONFIG_NOSYSTEM: '1',
    ...(auth ? { VX_GIT_TOKEN: auth.value } : {}),
    ...options.env,
  };
  // The token reaches git through the environment, never the command line.
  const credential = auth
    ? [
        '-c',
        'credential.helper=',
        '-c',
        'credential.helper=!f() { test "$1" = get && echo username=vorldx && echo "password=$VX_GIT_TOKEN"; }; f',
      ]
    : [];
  return new Promise((resolve, reject) => {
    const child = execFile(
      'git',
      [...credential, ...args],
      { cwd: options.cwd, env, maxBuffer: 32 * 1024 * 1024, timeout: 120_000 },
      (err, stdout, stderr) => {
        const raw: unknown = err ? (err as { code?: unknown }).code : 0;
        const code = typeof raw === 'number' ? raw : 1;
        if (code === 0 || options.okCodes?.includes(code)) resolve({ code, stdout, stderr });
        else reject(new GitError(code, stderr, stdout));
      },
    );
    if (options.input !== undefined) child.stdin?.end(options.input);
  });
}

const locks = new Map<string, Promise<unknown>>();

/** One git operation per repository at a time. */
export function withRepoLock<T>(repo: string, fn: () => Promise<T>): Promise<T> {
  const previous = locks.get(repo) ?? Promise.resolve();
  const run = previous.catch(() => undefined).then(fn);
  locks.set(
    repo,
    run.finally(() => (locks.get(repo) === run ? locks.delete(repo) : undefined)),
  );
  return run;
}

function remoteUrl(repo: string): string {
  return `${getServerEnv().FORGEJO_INTERNAL_URL.replace(/\/$/, '')}/${repo}.git`;
}

/** The bare copy of `repo`, fetched up to date with the caller's token. */
export async function mirror(
  repo: string,
  auth: ForgejoAuth,
  refs: string[] = ['main'],
): Promise<string> {
  const dir = path.join(getServerEnv().VX_DATA_DIR, 'git', `${repo}.git`);
  const exists = await stat(path.join(dir, 'HEAD')).then(
    () => true,
    () => false,
  );
  if (!exists) {
    await mkdir(dir, { recursive: true });
    await git(['init', '--quiet', '--bare'], { cwd: dir });
    await git(['config', 'user.useConfigOnly', 'true'], { cwd: dir });
  }
  try {
    await git(
      [
        'fetch',
        '--quiet',
        '--no-tags',
        '--force',
        remoteUrl(repo),
        ...refs.map((r) => `+refs/heads/${r}:refs/remotes/origin/${r}`),
      ],
      {
        cwd: dir,
        auth,
        env: { GIT_LFS_SKIP_SMUDGE: '1' },
      },
    );
  } catch (err) {
    if (err instanceof GitError && /403|401|not found|Authentication failed/i.test(err.stderr)) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have access to that repository.');
    }
    throw err;
  }
  return dir;
}

/** Push a commit to a branch of `repo` with the caller's token. */
export async function pushBranch(
  dir: string,
  repo: string,
  auth: ForgejoAuth,
  commit: string,
  branch: string,
): Promise<void> {
  try {
    await git(['push', '--quiet', '--force', remoteUrl(repo), `${commit}:refs/heads/${branch}`], {
      cwd: dir,
      auth,
    });
  } catch (err) {
    if (err instanceof GitError && /403|401|denied|protected/i.test(err.stderr)) {
      throw new AppError(403, 'FORBIDDEN', 'You cannot make branches in that repository.');
    }
    throw err;
  }
}

/** A commit with `tree` on top of `parent`, as `author`. */
export async function commitTree(
  dir: string,
  tree: string,
  parent: string,
  message: string,
  author: { name: string; email: string },
): Promise<string> {
  const who = {
    GIT_AUTHOR_NAME: author.name,
    GIT_AUTHOR_EMAIL: author.email,
    GIT_COMMITTER_NAME: author.name,
    GIT_COMMITTER_EMAIL: author.email,
  };
  const { stdout } = await git(['commit-tree', tree, '-p', parent, '-F', '-'], {
    cwd: dir,
    env: who,
    input: message,
  });
  return stdout.trim();
}

/** `parent`'s tree with one path set to an existing blob (or removed when blob is null). */
export async function treeWithPath(
  dir: string,
  parent: string,
  filePath: string,
  entry: { mode: string; blob: string } | null,
): Promise<string> {
  const scratch = await mkdtemp(path.join(tmpdir(), 'vx-index-'));
  const env = { GIT_INDEX_FILE: path.join(scratch, 'index') };
  try {
    await git(['read-tree', parent], { cwd: dir, env });
    if (entry)
      await git(
        ['update-index', '--add', '--cacheinfo', `${entry.mode},${entry.blob},${filePath}`],
        { cwd: dir, env },
      );
    else await git(['update-index', '--force-remove', '--', filePath], { cwd: dir, env });
    return (await git(['write-tree'], { cwd: dir, env })).stdout.trim();
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

/** Mode and blob of a path at a commit, or null if it is not there. */
export async function lsEntry(
  dir: string,
  commit: string,
  filePath: string,
): Promise<{ mode: string; blob: string } | null> {
  const { stdout } = await git(['ls-tree', commit, '--', filePath], { cwd: dir });
  const m = /^(\d{6}) blob ([0-9a-f]{40,64})\t/.exec(stdout);
  return m ? { mode: m[1], blob: m[2] } : null;
}

export async function revParse(dir: string, rev: string): Promise<string | null> {
  const res = await git(['rev-parse', '--verify', '--quiet', `${rev}^{commit}`], {
    cwd: dir,
    okCodes: [1],
  });
  return res.code === 0 ? res.stdout.trim() : null;
}
