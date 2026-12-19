import { describe, expect, it } from 'vitest';
import { computeLineDiffStats } from '../lineDiffStats';

describe('computeLineDiffStats (#201)', () => {
  it('counts a one-line edit in a large file as two changed lines', () => {
    const before = Array.from({ length: 2000 }, (_, index) => `line ${index}`).join('\n');
    const after = before.replace('line 1000', 'line one thousand');
    expect(computeLineDiffStats(before, after)).toEqual({ added: 1, removed: 1, changed: 2 });
  });

  it('counts an inserted block without shifting the rest of the file', () => {
    const before = Array.from({ length: 500 }, (_, index) => `line ${index}`).join('\n');
    const lines = before.split('\n');
    lines.splice(10, 0, 'new a', 'new b', 'new c');
    expect(computeLineDiffStats(before, lines.join('\n'))).toEqual({ added: 3, removed: 0, changed: 3 });
  });

  it('counts every line of a new file as added', () => {
    expect(computeLineDiffStats(undefined, 'a\nb\nc')).toEqual({ added: 3, removed: 0, changed: 3 });
  });

  it('reports zero for identical content', () => {
    expect(computeLineDiffStats('a\nb', 'a\nb').changed).toBe(0);
  });
});
