/**
 * Line diff for the Compare page: two columns, changed lines marked. Common
 * lines at both ends are trimmed first, so typical edits to long documents
 * stay cheap; the middle is compared with a longest-common-subsequence table.
 */

export type DiffKind = 'same' | 'removed' | 'added';

export interface DiffLine {
  kind: DiffKind;
  text: string;
}

export interface SideBySide {
  before: DiffLine[];
  after: DiffLine[];
  changed: boolean;
  /** True when the files were too long to compare line by line. */
  tooLong: boolean;
}

const MAX_CELLS = 4_000_000;

export function splitLines(text: string): string[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  if (lines.length > 1 && lines.at(-1) === '') lines.pop();
  return lines;
}

export function diffLines(beforeText: string, afterText: string): SideBySide {
  const a = splitLines(beforeText);
  const b = splitLines(afterText);
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const midA = a.slice(start, endA);
  const midB = b.slice(start, endB);
  const head = a.slice(0, start).map((text) => ({ kind: 'same' as const, text }));
  const tail = a.slice(endA).map((text) => ({ kind: 'same' as const, text }));
  const changed = midA.length > 0 || midB.length > 0;

  if ((midA.length + 1) * (midB.length + 1) > MAX_CELLS) {
    return {
      before: [...head, ...midA.map((text) => ({ kind: 'removed' as const, text })), ...tail],
      after: [...head, ...midB.map((text) => ({ kind: 'added' as const, text })), ...tail],
      changed,
      tooLong: true,
    };
  }

  // lcs[i][j] = length of the LCS of midA[i..] and midB[j..]
  const cols = midB.length + 1;
  const lcs = new Uint32Array((midA.length + 1) * cols);
  for (let i = midA.length - 1; i >= 0; i--) {
    for (let j = midB.length - 1; j >= 0; j--) {
      lcs[i * cols + j] =
        midA[i] === midB[j]
          ? lcs[(i + 1) * cols + j + 1] + 1
          : Math.max(lcs[(i + 1) * cols + j], lcs[i * cols + j + 1]);
    }
  }
  const before: DiffLine[] = [...head];
  const after: DiffLine[] = [...head];
  let i = 0;
  let j = 0;
  while (i < midA.length || j < midB.length) {
    if (i < midA.length && j < midB.length && midA[i] === midB[j]) {
      before.push({ kind: 'same', text: midA[i++] });
      after.push({ kind: 'same', text: midB[j++] });
    } else if (
      j < midB.length &&
      (i === midA.length || lcs[i * cols + j + 1] >= lcs[(i + 1) * cols + j])
    ) {
      after.push({ kind: 'added', text: midB[j++] });
    } else {
      before.push({ kind: 'removed', text: midA[i++] });
    }
  }
  before.push(...tail);
  after.push(...tail);
  return { before, after, changed, tooLong: false };
}
