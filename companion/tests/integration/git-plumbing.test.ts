import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { commitTree, git, lsEntry, revParse, treeWithPath } from '@/server/versions/git';

/**
 * The restore and undo algorithms (server/versions/changes.ts) on a real
 * repository: trees and blobs only, no checkout, so Git LFS pointers would be
 * kept exactly as they are.
 */

let dir: string;
const who = { name: 'Test', email: 'test@example.com' };

function sh(...args: string[]): string {
  return execFileSync(
    'git',
    [
      '-c',
      'user.name=Test',
      '-c',
      'user.email=test@example.com',
      '-c',
      'core.autocrlf=false',
      ...args,
    ],
    {
      cwd: dir,
      encoding: 'utf8',
    },
  ).trim();
}
function commit(files: Record<string, string | null>, message: string): string {
  for (const [name, content] of Object.entries(files)) {
    if (content === null) sh('rm', '--quiet', name);
    else {
      writeFileSync(path.join(dir, name), content);
      sh('add', name);
    }
  }
  sh('commit', '--quiet', '-m', message);
  return sh('rev-parse', 'HEAD');
}
const show = (rev: string, file: string) => sh('show', `${rev}:${file}`);
const LFS_POINTER =
  'version https://git-lfs.github.com/spec/v1\noid sha256:' + 'a'.repeat(64) + '\nsize 2400000\n';

let A: string, B: string, C: string;

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'vx-git-test-'));
  sh('init', '--quiet', '--initial-branch=main');
  A = commit(
    { 'sop.md': 'Deadline: 15 days\nReceipts: over 500\n', 'deck.pptx': LFS_POINTER },
    'first version',
  );
  B = commit(
    { 'sop.md': 'Deadline: 10 days\nReceipts: over 500\n', 'new.md': 'added by PR\n' },
    'Travel claims: 10-day deadline (#65)',
  );
  C = commit({ 'other.md': 'unrelated later change\n' }, 'Other change (#66)');
});

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('restore one file', () => {
  it('puts the old blob on top of main and leaves everything else', async () => {
    const old = await lsEntry(dir, A, 'sop.md');
    expect(old).not.toBeNull();
    const tree = await treeWithPath(dir, C, 'sop.md', old);
    const restored = await commitTree(
      dir,
      tree,
      C,
      'Restore sop.md to 2 Dec version\n\nReason: finance keeps 15 days',
      who,
    );
    expect(show(restored, 'sop.md')).toBe('Deadline: 15 days\nReceipts: over 500');
    expect(show(restored, 'other.md')).toBe('unrelated later change');
    expect(show(restored, 'new.md')).toBe('added by PR');
    expect(sh('rev-parse', `${restored}^`)).toBe(C);
    expect(sh('log', '-1', '--format=%an', restored)).toBe('Test');
  });

  it('keeps an LFS pointer byte for byte', async () => {
    const tree = await treeWithPath(dir, C, 'deck.pptx', await lsEntry(dir, A, 'deck.pptx'));
    const restored = await commitTree(dir, tree, C, 'Restore deck', who);
    expect(show(restored, 'deck.pptx') + '\n').toBe(LFS_POINTER);
  });

  it('can remove a path and reports missing ones', async () => {
    expect(await lsEntry(dir, A, 'new.md')).toBeNull();
    const tree = await treeWithPath(dir, C, 'new.md', null);
    const commitId = await commitTree(dir, tree, C, 'Remove', who);
    expect(await lsEntry(dir, commitId, 'new.md')).toBeNull();
    expect(await revParse(dir, 'no-such-ref')).toBeNull();
    expect(await revParse(dir, 'HEAD')).toBe(C);
  });
});

describe('undo a merged pull request', () => {
  it("reverses only that PR's changes, keeping later ones", async () => {
    const res = await git(['merge-tree', '--write-tree', `--merge-base=${B}`, C, `${B}^`], {
      cwd: dir,
      okCodes: [1],
    });
    expect(res.code).toBe(0);
    const undo = await commitTree(dir, res.stdout.split('\n')[0].trim(), C, 'Undo #65', who);
    expect(show(undo, 'sop.md')).toBe('Deadline: 15 days\nReceipts: over 500');
    expect(await lsEntry(dir, undo, 'new.md')).toBeNull();
    expect(show(undo, 'other.md')).toBe('unrelated later change');
  });

  it('reports a conflict when later work touched the same lines', async () => {
    const D = commit(
      { 'sop.md': 'Deadline: 12 days\nReceipts: over 500\n' },
      'Change the same line again (#67)',
    );
    const res = await git(['merge-tree', '--write-tree', `--merge-base=${B}`, D, `${B}^`], {
      cwd: dir,
      okCodes: [1],
    });
    expect(res.code).toBe(1);
  });
});
