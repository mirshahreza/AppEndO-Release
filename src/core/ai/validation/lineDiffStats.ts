/**
 * #201 — real line diff size (Myers O(ND), counts only). The proposal validator used to count
 * the whole edited file as "changed", so any edit to a file above the line cap was rejected.
 */
export type LineDiffStats = {
  added: number;
  removed: number;
  /** added + removed — the number the proposal line cap is checked against. */
  changed: number;
};

const splitLines = (text: string): string[] => (text === '' ? [] : text.split(/\r?\n/));

/** Shortest edit distance (insertions + deletions) between two line arrays. */
const myersEditDistance = (a: string[], b: string[]): number => {
  const n = a.length;
  const m = b.length;
  const max = n + m;
  if (max === 0) return 0;
  const offset = max;
  const v = new Int32Array(2 * max + 2);
  for (let d = 0; d <= max; d += 1) {
    for (let k = -d; k <= d; k += 2) {
      let x: number;
      if (k === -d || (k !== d && v[offset + k - 1]! < v[offset + k + 1]!)) {
        x = v[offset + k + 1]!;
      } else {
        x = v[offset + k - 1]! + 1;
      }
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) {
        x += 1;
        y += 1;
      }
      v[offset + k] = x;
      if (x >= n && y >= m) return d;
    }
  }
  return max;
};

export const computeLineDiffStats = (before: string | undefined, after: string): LineDiffStats => {
  const afterLines = splitLines(after);
  if (before === undefined) {
    return { added: afterLines.length, removed: 0, changed: afterLines.length };
  }
  let beforeLines = splitLines(before);
  let trimmedAfter = afterLines;

  // Trim the common prefix/suffix first — most agent edits are local.
  let start = 0;
  while (start < beforeLines.length && start < trimmedAfter.length && beforeLines[start] === trimmedAfter[start]) {
    start += 1;
  }
  let endBefore = beforeLines.length;
  let endAfter = trimmedAfter.length;
  while (endBefore > start && endAfter > start && beforeLines[endBefore - 1] === trimmedAfter[endAfter - 1]) {
    endBefore -= 1;
    endAfter -= 1;
  }
  beforeLines = beforeLines.slice(start, endBefore);
  trimmedAfter = trimmedAfter.slice(start, endAfter);

  const distance = myersEditDistance(beforeLines, trimmedAfter);
  // distance = removed + added and added - removed = length delta.
  const delta = trimmedAfter.length - beforeLines.length;
  const added = (distance + delta) / 2;
  const removed = (distance - delta) / 2;
  return { added, removed, changed: added + removed };
};
