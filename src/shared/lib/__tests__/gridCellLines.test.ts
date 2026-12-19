import { describe, expect, it } from 'vitest';

import { splitGridNewlineCellLines } from '../gridCellLines';

describe('splitGridNewlineCellLines', () => {
  it('splits trimmed non-empty lines', () => {
    expect(splitGridNewlineCellLines('Alpha\nBeta\n\n Gamma ')).toEqual(['Alpha', 'Beta', 'Gamma']);
  });

  it('returns empty array for blank values', () => {
    expect(splitGridNewlineCellLines(null)).toEqual([]);
    expect(splitGridNewlineCellLines('   ')).toEqual([]);
  });
});