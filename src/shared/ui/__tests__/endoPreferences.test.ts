// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import {
  ENDO_OPEN_STORAGE_KEY,
  ENDO_UI_STATE_STORAGE_KEY,
  createDefaultDockedEndoUiState,
  persistEndoOpen,
  persistEndoUiState,
  readStoredEndoOpen,
  readStoredEndoUiState,
  resolveOppositeSidebarDockSide,
} from '../endoPreferences';

describe('endoPreferences', () => {
  afterEach(() => {
    window.localStorage.clear();
    document.documentElement.dir = 'ltr';
  });

  it('persists and restores open state', () => {
    expect(readStoredEndoOpen()).toBe(false);
    persistEndoOpen(true);
    expect(window.localStorage.getItem(ENDO_OPEN_STORAGE_KEY)).toBe('true');
    expect(readStoredEndoOpen()).toBe(true);
  });

  it('persists and restores panel ui state', () => {
    persistEndoUiState({
      dockSide: 'right',
      panelPos: { x: 12, y: 34 },
      panelSize: { width: 480, height: 900 },
      isMaximized: true,
      activeSessionId: 42,
    });

    expect(readStoredEndoUiState()).toEqual({
      dockSide: 'right',
      panelPos: { x: 12, y: 34 },
      panelSize: { width: 480, height: 900 },
      isMaximized: true,
      activeSessionId: 42,
    });
  });

  it('rejects invalid stored ui state', () => {
    window.localStorage.setItem(ENDO_UI_STATE_STORAGE_KEY, JSON.stringify({ dockSide: 'top' }));
    expect(readStoredEndoUiState()).toBeNull();
  });

  it('defaults dock side opposite the sidebar', () => {
    document.documentElement.dir = 'ltr';
    expect(resolveOppositeSidebarDockSide()).toBe('right');
    expect(createDefaultDockedEndoUiState().dockSide).toBe('right');

    document.documentElement.dir = 'rtl';
    expect(resolveOppositeSidebarDockSide()).toBe('left');
    expect(createDefaultDockedEndoUiState().dockSide).toBe('left');
  });
});
