import { describe, expect, it } from 'vitest';
import { nextLogsPagePosition } from '../logs';

const page = (ids: number[], totalCount: number) => ({ items: ids.map((id) => ({ id })) as never[], totalCount });

describe('nextLogsPagePosition (#326)', () => {
  it('continues newest-first pages after the last id', () => {
    expect(nextLogsPagePosition({ limit: 2 }, [page([9, 8], 5), page([7, 6], 5)])).toEqual({ beforeId: 6 });
  });
  it('continues other orders and archived rows by offset', () => {
    expect(nextLogsPagePosition({ limit: 2, sortBy: 'actor' }, [page([1, 5], 5)])).toEqual({ offset: 2 });
    expect(nextLogsPagePosition({ limit: 2, includeArchived: true }, [page([9, 8], 5)])).toEqual({ offset: 2 });
  });
  it('stops when everything is loaded or a page is empty', () => {
    expect(nextLogsPagePosition({ limit: 2 }, [page([9, 8], 2)])).toBeUndefined();
    expect(nextLogsPagePosition({ limit: 2 }, [page([9, 8], 5), page([], 5)])).toBeUndefined();
  });
});
