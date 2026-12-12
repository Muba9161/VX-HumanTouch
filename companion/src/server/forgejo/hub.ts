import { getServerEnv, hubRepoFullName } from '@/server/config/env';
import {
  botAuth,
  encodePath,
  forgejoAll,
  forgejoJson,
  forgejoJsonOrNull,
  type ForgejoAuth,
} from './client';
import type { ForgejoContent, ForgejoLabel, ForgejoPull } from './types';

/** Common calls on the Knowledge Hub (and other repositories) in Forgejo. */

export function repoApi(repo: string = hubRepoFullName()): string {
  const [owner, name] = repo.split('/');
  return `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
}

/** The PR state labels, highest precedence first (see webhooks/labels). */
export const STATE_LABELS = [
  'Merged',
  'Conflict',
  'Changes requested',
  'Approved',
  'Sync',
  'Needs review',
] as const;
export type StateLabel = (typeof STATE_LABELS)[number];

let labelCache: { at: number; repo: string; byName: Map<string, number> } | null = null;

/** Label name -> id on a repository (cached for 10 minutes). */
export async function labelIds(repo: string = hubRepoFullName()): Promise<Map<string, number>> {
  if (labelCache && labelCache.repo === repo && Date.now() - labelCache.at < 10 * 60_000)
    return labelCache.byName;
  const labels = await forgejoAll<ForgejoLabel>(botAuth(), `${repoApi(repo)}/labels`);
  const byName = new Map(labels.map((l) => [l.name, l.id]));
  labelCache = { at: Date.now(), repo, byName };
  return byName;
}

/** Make `state` the PR's only state label; other labels stay. */
export async function setStateLabel(
  prNumber: number,
  state: StateLabel | null,
  repo: string = hubRepoFullName(),
): Promise<void> {
  const ids = await labelIds(repo);
  const current = await forgejoJson<ForgejoLabel[]>(
    botAuth(),
    `${repoApi(repo)}/issues/${prNumber}/labels`,
  );
  const keep = current
    .filter((l) => !(STATE_LABELS as readonly string[]).includes(l.name))
    .map((l) => l.id);
  const wanted = state ? ids.get(state) : undefined;
  const next = wanted ? [...keep, wanted] : keep;
  const same =
    next.length === current.length && next.every((id) => current.some((l) => l.id === id));
  if (same) return;
  await forgejoJson(botAuth(), `${repoApi(repo)}/issues/${prNumber}/labels`, {
    method: 'PUT',
    body: { labels: next },
  });
}

export function openPulls(
  auth: ForgejoAuth = botAuth(),
  repo: string = hubRepoFullName(),
): Promise<ForgejoPull[]> {
  return forgejoAll<ForgejoPull>(auth, `${repoApi(repo)}/pulls`, { state: 'open' }, 500);
}

export function getPull(
  auth: ForgejoAuth,
  number: number,
  repo: string = hubRepoFullName(),
): Promise<ForgejoPull | null> {
  return forgejoJsonOrNull<ForgejoPull>(auth, `${repoApi(repo)}/pulls/${number}`);
}

export async function openPull(
  auth: ForgejoAuth,
  input: { head: string; title: string; body: string; base?: string },
  repo: string = hubRepoFullName(),
): Promise<ForgejoPull> {
  const existing = (await openPulls(botAuth(), repo)).find((p) => p.head.ref === input.head);
  if (existing) return existing;
  return forgejoJson<ForgejoPull>(auth, `${repoApi(repo)}/pulls`, {
    method: 'POST',
    body: { head: input.head, base: input.base ?? 'main', title: input.title, body: input.body },
  });
}

export async function branchExists(
  branch: string,
  repo: string = hubRepoFullName(),
): Promise<boolean> {
  return (
    (await forgejoJsonOrNull(botAuth(), `${repoApi(repo)}/branches/${encodePath(branch)}`)) !== null
  );
}

/** A file's metadata (and base64 content for small files) at a ref, or null. */
export function getContent(
  auth: ForgejoAuth,
  path: string,
  ref = 'main',
  repo: string = hubRepoFullName(),
): Promise<ForgejoContent | null> {
  return forgejoJsonOrNull<ForgejoContent>(auth, `${repoApi(repo)}/contents/${encodePath(path)}`, {
    query: { ref },
  });
}

/** The divisions: folders under divisions/ in the hub. */
export async function listDivisions(auth: ForgejoAuth): Promise<string[]> {
  const entries = await forgejoJsonOrNull<ForgejoContent[]>(
    auth,
    `${repoApi()}/contents/divisions`,
    { query: { ref: 'main' } },
  );
  return (entries ?? [])
    .filter((e) => e.type === 'dir' && /^[a-z0-9][a-z0-9-]*$/.test(e.name))
    .map((e) => e.name)
    .sort();
}

/** The portal's web address for a repository path, e.g. for links in pages. */
export function webUrl(path: string): string {
  return `${getServerEnv().VX_PUBLIC_URL.replace(/\/$/, '')}/${path.replace(/^\//, '')}`;
}
