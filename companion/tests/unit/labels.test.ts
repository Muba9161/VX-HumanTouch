import { describe, expect, it } from 'vitest';
import type { ForgejoReview } from '@/server/forgejo/types';
import { stateFor } from '@/server/webhooks/labels';

const pr = (
  over: Partial<{
    state: 'open' | 'closed';
    merged: boolean;
    mergeable: boolean;
    ref: string;
  }> = {},
) => ({
  state: over.state ?? 'open',
  merged: over.merged ?? false,
  mergeable: over.mergeable ?? true,
  head: { ref: over.ref ?? 'arjun-patch-1', sha: 'abc' },
});
let nextId = 1;
const review = (
  login: string,
  state: string,
  extra: Partial<ForgejoReview> = {},
): ForgejoReview => ({
  id: nextId++,
  state,
  official: true,
  stale: false,
  dismissed: false,
  user: { login },
  ...extra,
});

describe('PR state labels', () => {
  it('follows Merged > Conflict > Changes requested > Approved > Sync > Needs review', () => {
    expect(
      stateFor(pr({ merged: true, mergeable: false }), [review('rahul', 'REQUEST_CHANGES')]),
    ).toBe('Merged');
    expect(stateFor(pr({ mergeable: false }), [review('rahul', 'APPROVED')])).toBe('Conflict');
    expect(stateFor(pr(), [review('rahul', 'APPROVED'), review('doc', 'REQUEST_CHANGES')])).toBe(
      'Changes requested',
    );
    expect(stateFor(pr({ ref: 'sync/crm-app-20261211-1042' }), [review('rahul', 'APPROVED')])).toBe(
      'Approved',
    );
    expect(stateFor(pr({ ref: 'sync/crm-app-20261211-1042' }), [])).toBe('Sync');
    expect(stateFor(pr(), [])).toBe('Needs review');
  });

  it("uses each reviewer's latest standing review", () => {
    const first = review('rahul', 'REQUEST_CHANGES');
    const later = review('rahul', 'APPROVED');
    expect(stateFor(pr(), [later, first])).toBe('Approved');
    expect(stateFor(pr(), [review('rahul', 'REQUEST_CHANGES', { dismissed: true })])).toBe(
      'Needs review',
    );
    expect(stateFor(pr(), [review('rahul', 'APPROVED', { stale: true })])).toBe('Needs review');
    expect(stateFor(pr(), [review('rahul', 'APPROVED'), review('rahul', 'COMMENT')])).toBe(
      'Approved',
    );
  });

  it('only counts approvals from people allowed to approve', () => {
    expect(stateFor(pr(), [review('priya', 'APPROVED', { official: false })])).toBe('Needs review');
  });

  it('clears the state of a closed, unmerged PR', () => {
    expect(stateFor(pr({ state: 'closed' }), [])).toBeNull();
  });
});
