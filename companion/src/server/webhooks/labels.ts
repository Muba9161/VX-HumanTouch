import { hubRepoFullName } from '@/server/config/env';
import { botAuth, forgejoAll, ForgejoError } from '@/server/forgejo/client';
import { getPull, openPulls, repoApi, setStateLabel, type StateLabel } from '@/server/forgejo/hub';
import type { ForgejoPull, ForgejoReview } from '@/server/forgejo/types';

/**
 * Pull request state labels on the hub (canvas: Pull requests): exactly one of
 * Merged > Conflict > Changes requested > Approved > Sync > Needs review,
 * recomputed from Forgejo's own data whenever a PR or main changes.
 */

/** Each reviewer's latest standing review: stale, dismissed and comment-only ones do not count. */
function standingReviews(reviews: ForgejoReview[]): ForgejoReview[] {
  const latest = new Map<string, ForgejoReview>();
  for (const r of [...reviews].sort((a, b) => a.id - b.id)) {
    if (!r.user || r.dismissed || r.stale) continue;
    if (r.state !== 'APPROVED' && r.state !== 'REQUEST_CHANGES') continue;
    latest.set(r.user.login, r);
  }
  return [...latest.values()];
}

export function stateFor(
  pull: Pick<ForgejoPull, 'state' | 'merged' | 'mergeable' | 'head'>,
  reviews: ForgejoReview[],
): StateLabel | null {
  if (pull.merged) return 'Merged';
  if (pull.state === 'closed') return null;
  if (pull.mergeable === false) return 'Conflict';
  const standing = standingReviews(reviews);
  if (standing.some((r) => r.state === 'REQUEST_CHANGES')) return 'Changes requested';
  if (standing.some((r) => r.state === 'APPROVED' && r.official)) return 'Approved';
  if (pull.head.ref.startsWith('sync/')) return 'Sync';
  return 'Needs review';
}

export async function relabel(number: number): Promise<void> {
  const auth = botAuth();
  const pull = await getPull(auth, number);
  if (!pull) return;
  const reviews = await forgejoAll<ForgejoReview>(auth, `${repoApi()}/pulls/${number}/reviews`);
  await setStateLabel(number, stateFor(pull, reviews));
}

async function relabelOpen(): Promise<void> {
  for (const pull of await openPulls()) {
    await relabel(pull.number).catch((err) => logFailure(pull.number, err));
  }
}

function logFailure(number: number, err: unknown): void {
  const detail =
    err instanceof ForgejoError
      ? `${err.status} ${err.detail}`
      : err instanceof Error
        ? err.message
        : String(err);
  console.error(`[labels] #${number} not relabelled: ${detail}`);
}

let pendingRecheck: NodeJS.Timeout[] = [];

/**
 * After main moves, Forgejo re-tests every open PR for conflicts in the
 * background, so check again a little later (twice), coalescing bursts.
 */
export function scheduleRecheck(): void {
  for (const t of pendingRecheck) clearTimeout(t);
  pendingRecheck = [15_000, 90_000].map((ms) =>
    setTimeout(() => void relabelOpen().catch((e) => logFailure(0, e)), ms),
  );
}

interface HookPayload {
  ref?: string;
  number?: number;
  pull_request?: { number: number };
  repository?: { full_name?: string };
}

/** Handle one webhook delivery. Only the Knowledge Hub's events matter. */
export async function handleHook(event: string, payload: HookPayload): Promise<string> {
  if ((payload.repository?.full_name ?? '').toLowerCase() !== hubRepoFullName().toLowerCase())
    return 'ignored: not the hub';
  if (event === 'push') {
    if (payload.ref === 'refs/heads/main') scheduleRecheck();
    return 'push noted';
  }
  const number = payload.pull_request?.number ?? payload.number;
  if (!event.startsWith('pull_request') || !number) return `ignored: ${event}`;
  await relabel(number);
  // Conflicts are worked out after the event; look again shortly.
  setTimeout(() => void relabel(number).catch((err) => logFailure(number, err)), 20_000);
  return `relabelled #${number}`;
}
