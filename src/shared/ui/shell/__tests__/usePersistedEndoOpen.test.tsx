// @vitest-environment jsdom
import { renderHook, act } from '@testing-library/react';
import { describe, expect, it, beforeEach } from 'vitest';
import { ENDO_OPEN_STORAGE_KEY } from '../../endoPreferences';
import {
  closePersistedEndoOpen,
  resetPersistedEndoOpenForTests,
  usePersistedEndoOpen,
} from '../usePersistedEndoOpen';

describe('usePersistedEndoOpen', () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetPersistedEndoOpenForTests();
  });

  it('reads initial open state from storage', () => {
    window.localStorage.setItem(ENDO_OPEN_STORAGE_KEY, 'true');
    resetPersistedEndoOpenForTests();

    const { result } = renderHook(() => usePersistedEndoOpen());
    expect(result.current[0]).toBe(true);
  });

  it('persists open state changes', () => {
    const { result } = renderHook(() => usePersistedEndoOpen());

    act(() => {
      result.current[1](true);
    });
    expect(result.current[0]).toBe(true);
    expect(window.localStorage.getItem(ENDO_OPEN_STORAGE_KEY)).toBe('true');
  });

  it('shares state across hook instances', () => {
    const host = renderHook(() => usePersistedEndoOpen());
    const shell = renderHook(() => usePersistedEndoOpen());

    act(() => {
      host.result.current[1](true);
    });
    expect(shell.result.current[0]).toBe(true);
  });

  it('closes from auth lifecycle helpers', () => {
    const { result } = renderHook(() => usePersistedEndoOpen());

    act(() => {
      result.current[1](true);
    });
    expect(result.current[0]).toBe(true);

    act(() => {
      closePersistedEndoOpen();
    });
    expect(result.current[0]).toBe(false);
    expect(window.localStorage.getItem(ENDO_OPEN_STORAGE_KEY)).toBe('false');
  });
});
