import { describe, expect, it } from 'vitest';
import { diffLines, splitLines } from '@/server/versions/diff';

const OLD =
  '## Deadline\nSubmit claims within 15 days of return.\n## Receipts\nAttach every receipt over ₹500.\n';
const NEW =
  '## Deadline\nSubmit claims within 10 days of return.\n## Receipts\nAttach every receipt over ₹500.\n';

describe('diffLines', () => {
  it('marks the changed line on both sides (canvas: Compare and restore)', () => {
    const d = diffLines(OLD, NEW);
    expect(d.changed).toBe(true);
    expect(d.before.filter((l) => l.kind === 'removed').map((l) => l.text)).toEqual([
      'Submit claims within 15 days of return.',
    ]);
    expect(d.after.filter((l) => l.kind === 'added').map((l) => l.text)).toEqual([
      'Submit claims within 10 days of return.',
    ]);
    expect(d.before).toHaveLength(4);
    expect(d.after).toHaveLength(4);
  });

  it('handles identical files, additions and deletions', () => {
    expect(diffLines(OLD, OLD).changed).toBe(false);
    const added = diffLines('a\nb\n', 'a\nx\nb\n');
    expect(added.after.map((l) => l.kind)).toEqual(['same', 'added', 'same']);
    expect(added.before.map((l) => l.kind)).toEqual(['same', 'same']);
    const removed = diffLines('a\nb\nc\n', 'a\nc\n');
    expect(removed.before.map((l) => l.kind)).toEqual(['same', 'removed', 'same']);
  });

  it('treats Windows line endings as the same text', () => {
    expect(diffLines('a\r\nb\r\n', 'a\nb\n').changed).toBe(false);
    expect(splitLines('a\nb\n')).toEqual(['a', 'b']);
  });

  it('falls back to a block diff for very long files', () => {
    const a = Array.from({ length: 2500 }, (_, i) => `a${i}`).join('\n');
    const b = Array.from({ length: 2500 }, (_, i) => `b${i}`).join('\n');
    const d = diffLines(a, b);
    expect(d.tooLong).toBe(true);
    expect(d.before.every((l) => l.kind === 'removed')).toBe(true);
  });
});
