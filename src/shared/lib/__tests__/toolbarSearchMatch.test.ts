import { describe, expect, it } from 'vitest';
import { rowMatchesToolbarSearch } from '../toolbarSearchMatch';

describe('rowMatchesToolbarSearch', () => {
  const row = { title: 'Alpha', code: 'SECRET-1', note: 'internal', id: 42 };

  it('limits client search to explicit fields', () => {
    expect(rowMatchesToolbarSearch(row, 'alpha', ['title'])).toBe(true);
    expect(rowMatchesToolbarSearch(row, 'secret', ['title'])).toBe(false);
    expect(rowMatchesToolbarSearch(row, 'secret', ['code'])).toBe(true);
  });

  it('falls back to all row values when no fields are provided', () => {
    expect(rowMatchesToolbarSearch(row, 'internal', undefined)).toBe(true);
  });
});