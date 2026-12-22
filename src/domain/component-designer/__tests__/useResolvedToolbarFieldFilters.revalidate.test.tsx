/**
 * @vitest-environment jsdom
 *
 * Revalidating a LOV filter whose options did not change must keep the resolved filter list
 * as the same array. The runtime grid revalidated on every new list, and options served from
 * the 5-minute cache made that a synchronous loop that froze the page (Hawiety image-fix).
 */
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import type { DesignerGridToolbarFieldFilterConfig } from '../designerGridToolbarConfig';

const loadMock = vi.fn(async () => [
  { value: 'a', label: 'Alpha' },
  { value: 'b', label: 'Beta' },
]);

vi.mock('../useDesignerLovOptions', () => ({
  loadDesignerLovOptions: (...args: unknown[]) => loadMock(...(args as [])),
  resolveDesignerLovEndpoint: (lovRef: string) => `/api/lov/${lovRef}`,
}));

const { useResolvedToolbarFieldFilters, toolbarLovOptionListsEqual } = await import('../useResolvedToolbarFieldFilters');

const FILTERS: DesignerGridToolbarFieldFilterConfig[] = [
  {
    id: 'status',
    field: 'status',
    label: 'Status',
    controlType: 'select',
    optionsSource: 'lov',
    lovRef: 'statusLov',
  } as DesignerGridToolbarFieldFilterConfig,
];

afterEach(() => {
  cleanup();
  loadMock.mockClear();
});

describe('useResolvedToolbarFieldFilters revalidate', () => {
  it('keeps the same resolved list when revalidated options are unchanged', async () => {
    const { result } = renderHook(() => useResolvedToolbarFieldFilters(FILTERS));
    await waitFor(() => expect(result.current.fieldFilters[0]?.options).toHaveLength(2));
    const before = result.current.fieldFilters;

    await act(async () => {
      await result.current.revalidateLovFilter('status');
    });

    expect(loadMock).toHaveBeenCalledTimes(2);
    expect(result.current.fieldFilters).toBe(before);
  });

  it('replaces the resolved list when revalidated options change', async () => {
    const { result } = renderHook(() => useResolvedToolbarFieldFilters(FILTERS));
    await waitFor(() => expect(result.current.fieldFilters[0]?.options).toHaveLength(2));
    const before = result.current.fieldFilters;

    loadMock.mockResolvedValueOnce([{ value: 'c', label: 'Gamma' }]);
    await act(async () => {
      await result.current.revalidateLovFilter('status');
    });

    expect(result.current.fieldFilters).not.toBe(before);
    expect(result.current.fieldFilters[0]?.options).toEqual([{ value: 'c', label: 'Gamma' }]);
  });

  it('settles when a caller revalidates every time the resolved list changes', async () => {
    const { result } = renderHook(() => {
      const resolved = useResolvedToolbarFieldFilters(FILTERS);
      const { fieldFilters, revalidateLovFilter } = resolved;
      React.useEffect(() => {
        void revalidateLovFilter('status');
      }, [fieldFilters, revalidateLovFilter]);
      return resolved;
    });
    await waitFor(() => expect(result.current.fieldFilters[0]?.options).toHaveLength(2));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    const calls = loadMock.mock.calls.length;
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(loadMock.mock.calls.length).toBe(calls);
    expect(calls).toBeLessThan(10);
  });
});

describe('toolbarLovOptionListsEqual', () => {
  it('compares values and labels in order', () => {
    expect(toolbarLovOptionListsEqual([{ value: 'a', label: 'A' }], [{ value: 'a', label: 'A' }])).toBe(true);
    expect(toolbarLovOptionListsEqual([{ value: 'a', label: 'A' }], [{ value: 'a', label: 'B' }])).toBe(false);
    expect(toolbarLovOptionListsEqual([], [{ value: 'a', label: 'A' }])).toBe(false);
  });
});
