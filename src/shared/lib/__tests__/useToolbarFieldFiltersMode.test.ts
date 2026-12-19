/**
 * @vitest-environment jsdom
 */
import { describe, expect, it, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

import { useToolbarFieldFiltersMode } from '../useToolbarFieldFiltersMode';

describe('useToolbarFieldFiltersMode', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('persists visibility under a prefixed storage key', () => {
    const { result } = renderHook(() => useToolbarFieldFiltersMode('demo-list', 'bc.toolbarFilters.'));
    expect(result.current.fieldFiltersVisible).toBe(false);

    act(() => {
      result.current.setFieldFiltersVisible(true);
    });
    expect(result.current.fieldFiltersVisible).toBe(true);
    expect(window.localStorage.getItem('bc.toolbarFilters.demo-list')).toBe('1');

    act(() => {
      result.current.toggleFieldFilters();
    });
    expect(result.current.fieldFiltersVisible).toBe(false);
  });
});