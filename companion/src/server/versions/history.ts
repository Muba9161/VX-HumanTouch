import { z } from 'zod';
import type { Caller } from '@/server/auth/identity';
import { hubRepoFullName } from '@/server/config/env';
import { encodePath, forgejoFetch, forgejoJson, viaForgejo } from '@/server/forgejo/client';
import { repoApi, webUrl } from '@/server/forgejo/hub';
import type { ForgejoCommit } from '@/server/forgejo/types';
import { istDateTime } from '@/server/lib/format';
import { NotFoundError } from '@/server/lib/http';
import { parseOrThrow, repoPathSchema, repoSchema, shaSchema } from '@/server/lib/validation';

/** Every saved version of a file (Forgejo's file history), and the file at a version. */

export interface Version {
  sha: string;
  date: Date;
  author: string;
  message: string;
  pr: number | null;
}

export const fileRefSchema = z.object({ repo: repoSchema, path: repoPathSchema });

export function parseFileRef(input: { repo?: string | null; path?: string | null }) {
  return parseOrThrow(fileRefSchema, {
    repo: input.repo || hubRepoFullName(),
    path: (input.path ?? '').replace(/^\/+/, ''),
  });
}

export async function fileHistory(
  caller: Caller,
  repo: string,
  filePath: string,
  limit = 50,
): Promise<Version[]> {
  const commits = await viaForgejo(
    () =>
      forgejoJson<ForgejoCommit[]>(caller.auth, `${repoApi(repo)}/commits`, {
        query: {
          sha: 'main',
          path: filePath,
          limit,
          stat: false,
          verification: false,
          files: false,
        },
      }),
    'That repository was not found, or you do not have access to it.',
  );
  return commits.map((c) => {
    const subject = c.commit.message.split('\n')[0];
    const pr =
      /\(#(\d+)\)\s*$/.exec(subject)?.[1] ??
      /^Merge pull request '.*' \(#(\d+)\)/.exec(subject)?.[1];
    return {
      sha: c.sha,
      date: new Date(c.commit.author.date),
      author: c.author?.login ?? c.commit.author.name,
      message: subject,
      pr: pr ? Number(pr) : null,
    };
  });
}

/** Lines for `vorldx history`: sha, date, author, message (tab-separated). */
export function historyText(versions: Version[]): string {
  return versions
    .map((v) =>
      [v.sha, istDateTime(v.date), v.author, v.message.replace(/[\t\r\n]+/g, ' ')].join('\t'),
    )
    .join('\n');
}

export interface FileAtVersion {
  exists: boolean;
  /** Text content, when the file is text and not too large to show. */
  text: string | null;
  size: number;
  lfs: boolean;
  binary: boolean;
}

const MAX_TEXT_BYTES = 512 * 1024;

/** A file as it was at `ref`. LFS files report their real size from the pointer. */
export async function fileAt(
  caller: Caller,
  repo: string,
  filePath: string,
  ref: string,
): Promise<FileAtVersion> {
  const res = await forgejoFetch(caller.auth, `${repoApi(repo)}/raw/${encodePath(filePath)}`, {
    query: { ref },
  });
  if (res.status === 404) return { exists: false, text: null, size: 0, lfs: false, binary: false };
  if (!res.ok) throw new NotFoundError('That version could not be read.');
  const bytes = Buffer.from(await res.arrayBuffer());
  const pointer =
    /^version https:\/\/git-lfs\.github\.com\/spec\/v1\noid sha256:[0-9a-f]{64}\nsize (\d+)\n?$/.exec(
      bytes.length < 300 ? bytes.toString('utf8') : '',
    );
  if (pointer)
    return { exists: true, text: null, size: Number(pointer[1]), lfs: true, binary: true };
  const binary = bytes.subarray(0, 8000).includes(0);
  const text = !binary && bytes.length <= MAX_TEXT_BYTES ? bytes.toString('utf8') : null;
  return { exists: true, text, size: bytes.length, lfs: false, binary };
}

export function checkSha(value: string | null | undefined): string {
  return parseOrThrow(shaSchema, value ?? '');
}

/** Forgejo links for a version: open it, download it (LFS-aware), see its history. */
export function versionLinks(repo: string, filePath: string, sha: string) {
  const p = encodePath(filePath);
  return {
    view: webUrl(`${repo}/src/commit/${sha}/${p}`),
    download: webUrl(`${repo}/media/commit/${sha}/${p}`),
    history: webUrl(`${repo}/commits/branch/main/${p}`),
  };
}
