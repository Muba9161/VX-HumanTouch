import path from 'node:path';
import { z } from 'zod';
import { audit } from '@/server/audit';
import type { Caller } from '@/server/auth/identity';
import { hubRepoFullName, publicHost } from '@/server/config/env';
import { forgejoJsonOrNull, viaForgejo } from '@/server/forgejo/client';
import { getPull, openPull, repoApi } from '@/server/forgejo/hub';
import type { ForgejoRepo } from '@/server/forgejo/types';
import { istDate, shortDay } from '@/server/lib/format';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '@/server/lib/http';
import {
  parseOrThrow,
  reasonSchema,
  repoPathSchema,
  repoSchema,
  shaSchema,
  str,
} from '@/server/lib/validation';
import {
  commitTree,
  git,
  lsEntry,
  mirror,
  pushBranch,
  revParse,
  treeWithPath,
  withRepoLock,
} from './git';

/**
 * Going back without losing anything (canvas: Versions; worked example 9).
 * Restore one file to an older version, or undo a merged pull request: both
 * become a new branch and a pull request opened by the person who asked, so
 * they are reviewed like any change and can themselves be undone.
 */

async function requirePush(caller: Caller, repo: string): Promise<void> {
  const info = await viaForgejo(() => forgejoJsonOrNull<ForgejoRepo>(caller.auth, repoApi(repo)));
  if (!info)
    throw new NotFoundError('That repository was not found, or you do not have access to it.');
  if (!info.permissions?.push)
    throw new ForbiddenError(
      'You can read this repository but not change it, so you cannot restore or undo here.',
    );
}

function author(caller: Caller) {
  return {
    name: caller.fullName || caller.login,
    email: caller.email || `${caller.login}@noreply.${publicHost()}`,
  };
}

/** "Travel-Claims-SOP.md" -> "travel-claims-sop" for branch names. */
export function branchSlug(name: string): string {
  return (
    name
      .replace(/\.[A-Za-z0-9]+$/, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'file'
  );
}

async function isAncestor(dir: string, commit: string, of: string): Promise<boolean> {
  return (
    (await git(['merge-base', '--is-ancestor', commit, of], { cwd: dir, okCodes: [1] })).code === 0
  );
}

const restoreSchema = z.object({
  repo: repoSchema,
  path: repoPathSchema,
  version: shaSchema,
  reason: reasonSchema,
});

export async function restoreFile(caller: Caller, body: Record<string, unknown>) {
  const input = parseOrThrow(restoreSchema, {
    repo: str(body.repo) || hubRepoFullName(),
    path: str(body.path).replace(/^\/+/, ''),
    version: str(body.version).toLowerCase(),
    reason: str(body.reason),
  });
  if (!input.reason)
    throw new ValidationError('Say why you are restoring it; the reviewer sees this.', {
      reason: 'Required.',
    });
  await requirePush(caller, input.repo);

  return withRepoLock(input.repo, async () => {
    const dir = await mirror(input.repo, caller.auth);
    const main = await revParse(dir, 'refs/remotes/origin/main');
    const version = await revParse(dir, input.version);
    if (!main || !version || !(await isAncestor(dir, version, main))) {
      throw new NotFoundError('That version is not in the history of main.');
    }
    const old = await lsEntry(dir, version, input.path);
    if (!old) throw new ValidationError('The file did not exist in that version.');
    const current = await lsEntry(dir, main, input.path);
    if (current && current.blob === old.blob && current.mode === old.mode) {
      throw new ConflictError("Today's version is already the same as that version.");
    }

    const [who, when] = (
      await git(['log', '-1', '--format=%an%x09%cI', version], { cwd: dir })
    ).stdout
      .trim()
      .split('\t');
    const name = path.posix.basename(input.path);
    const title = `Restore ${name} to ${shortDay(new Date(when))} version`;
    const tree = await treeWithPath(dir, main, input.path, old);
    const commit = await commitTree(
      dir,
      tree,
      main,
      `${title}\n\nReason: ${input.reason}\nRestores ${input.path} to version ${version.slice(0, 10)}.`,
      author(caller),
    );
    const branch = `restore/${caller.login}-${istDate()}-${branchSlug(name)}`;
    await pushBranch(dir, input.repo, caller.auth, commit, branch);
    const pr = await viaForgejo(() =>
      openPull(
        caller.auth,
        {
          head: branch,
          title,
          body: [
            `**Why:** ${input.reason}`,
            '',
            `Brings \`${input.path}\` back to the version of ${shortDay(new Date(when))} (\`${version.slice(0, 10)}\`, by ${who}).`,
            'A maintainer approves it like any other change. The newer version stays in history, and this restore can be undone too.',
          ].join('\n'),
        },
        input.repo,
      ),
    );
    await audit(caller.login, 'restore-file', `${input.repo}:${input.path}`, {
      version,
      pr: pr.number,
      reason: input.reason,
    });
    return { pr_number: pr.number, pr_url: pr.html_url, branch };
  });
}

const undoSchema = z.object({
  repo: repoSchema,
  pr: z.coerce.number().int().positive(),
  reason: reasonSchema,
});

export async function undoPull(caller: Caller, body: Record<string, unknown>) {
  const input = parseOrThrow(undoSchema, {
    repo: str(body.repo) || hubRepoFullName(),
    pr: str(body.pr),
    reason: str(body.reason),
  });
  if (!input.reason)
    throw new ValidationError('Say why you are undoing it; the reviewer sees this.', {
      reason: 'Required.',
    });
  const pull = await viaForgejo(
    () => getPull(caller.auth, input.pr, input.repo),
    'That pull request was not found.',
  );
  if (!pull) throw new NotFoundError('That pull request was not found.');
  if (!pull.merged || !pull.merge_commit_sha)
    throw new ValidationError('Only merged pull requests can be undone.');
  await requirePush(caller, input.repo);

  return withRepoLock(input.repo, async () => {
    const dir = await mirror(input.repo, caller.auth);
    const main = await revParse(dir, 'refs/remotes/origin/main');
    const merged = await revParse(dir, pull.merge_commit_sha!);
    if (!main || !merged || !(await isAncestor(dir, merged, main))) {
      throw new ValidationError(`#${input.pr} was not merged into main.`);
    }
    const before = await revParse(dir, `${merged}^`);
    if (!before) throw new ValidationError(`#${input.pr} has nothing to undo.`);

    // Merge "main" with "main before #n", using #n as the base: main without #n's changes.
    const result = await git(
      ['merge-tree', '--write-tree', `--merge-base=${merged}`, main, before],
      { cwd: dir, okCodes: [1] },
    );
    if (result.code === 1) {
      throw new ConflictError(
        `Later changes touched the same lines as #${input.pr}, so it cannot be undone automatically. Restore the files one by one from their history, or ask a maintainer.`,
      );
    }
    const tree = result.stdout.split('\n')[0].trim();
    const mainTree = (await git(['rev-parse', `${main}^{tree}`], { cwd: dir })).stdout.trim();
    if (tree === mainTree)
      throw new ConflictError(`Nothing to undo: main no longer has the changes from #${input.pr}.`);

    const title = `Undo "${pull.title.slice(0, 120)}" (#${input.pr})`;
    const commit = await commitTree(
      dir,
      tree,
      main,
      `${title}\n\nReason: ${input.reason}\nReverses ${merged.slice(0, 10)}.`,
      author(caller),
    );
    const branch = `undo/${caller.login}-${istDate()}-pr-${input.pr}`;
    await pushBranch(dir, input.repo, caller.auth, commit, branch);
    const pr = await viaForgejo(() =>
      openPull(
        caller.auth,
        {
          head: branch,
          title,
          body: [
            `**Why:** ${input.reason}`,
            '',
            `Reverses #${input.pr} (${pull.title}). Everything it changed goes back to how it was before; later changes stay.`,
            'A maintainer approves it like any other change, and it can itself be undone.',
          ].join('\n'),
        },
        input.repo,
      ),
    );
    await audit(caller.login, 'undo-pr', `${input.repo}#${input.pr}`, {
      pr: pr.number,
      reason: input.reason,
    });
    return { pr_number: pr.number, pr_url: pr.html_url, branch };
  });
}
