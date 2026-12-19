// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import type React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const dock = vi.hoisted(() => ({
  persistEndoDockWidth: vi.fn(),
}));
vi.mock('../../../shared/ui/endoDock', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../shared/ui/endoDock')>()),
  ...dock,
  readStoredEndoDockWidth: () => 400,
}));
const prefs = vi.hoisted(() => ({ persistEndoUiState: vi.fn() }));
vi.mock('../../../shared/ui/endoPreferences', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../shared/ui/endoPreferences')>()),
  ...prefs,
}));

import { getMaximizedPanelBounds, PANEL_MIN_WIDTH } from '../endoPanelChrome';
import { useEndoPanelLayout } from '../useEndoPanelLayout';

const floating = {
  isMaximized: false,
  dockSide: 'none' as const,
  panelPos: { x: 24, y: 90 },
  panelSize: { width: 420, height: 600 },
  activeSessionId: null,
};

const setup = (overrides: Partial<Parameters<typeof useEndoPanelLayout>[0]> = {}) =>
  renderHook((props: Parameters<typeof useEndoPanelLayout>[0]) => useEndoPanelLayout(props), {
    initialProps: {
      isOpen: true,
      isOverlayShell: false,
      activeSessionId: 7,
      initialEndoUiState: floating as never,
      ...overrides,
    },
  });

const mouseDown = (x: number, y: number, target: Element = document.createElement('div')) =>
  ({ clientX: x, clientY: y, target, preventDefault: vi.fn(), stopPropagation: vi.fn() }) as unknown as React.MouseEvent<HTMLDivElement>;

const moveMouse = (x: number, y: number) => {
  document.dispatchEvent(new MouseEvent('mousemove', { clientX: x, clientY: y }));
};
const releaseMouse = () => {
  document.dispatchEvent(new MouseEvent('mouseup'));
};

describe('useEndoPanelLayout', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1600 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 1000 });
  });
  afterEach(() => {
    releaseMouse();
  });

  it('starts from the stored floating layout and persists it with the active session', () => {
    const { result } = setup();
    expect(result.current.panelPos).toEqual({ x: 24, y: 90 });
    expect(result.current.panelSize).toEqual({ width: 420, height: 600 });
    expect(result.current.effectiveDockSide).toBe('none');
    expect(prefs.persistEndoUiState).toHaveBeenLastCalledWith({
      dockSide: 'none',
      panelPos: { x: 24, y: 90 },
      panelSize: { width: 420, height: 600 },
      isMaximized: false,
      activeSessionId: 7,
    });
  });

  it('maximizes to the viewport bounds and restores the previous window', () => {
    const { result } = setup();
    act(() => result.current.togglePanelMaximize());
    const bounds = getMaximizedPanelBounds();
    expect(result.current.isPanelMaximized).toBe(true);
    expect(result.current.panelPos).toEqual({ x: bounds.x, y: bounds.y });
    expect(result.current.panelSize).toEqual({ width: bounds.width, height: bounds.height });
    act(() => result.current.togglePanelMaximize());
    expect(result.current.isPanelMaximized).toBe(false);
    expect(result.current.panelPos).toEqual({ x: 24, y: 90 });
    expect(result.current.panelSize).toEqual({ width: 420, height: 600 });
  });

  it('docks to a side at the dock width and full height, then undocks back to a maximized window', () => {
    const { result } = setup();
    act(() => result.current.togglePanelMaximize());
    act(() => result.current.togglePanelDock('right'));
    expect(result.current.panelDockSide).toBe('right');
    expect(result.current.isPanelMaximized).toBe(false);
    expect(result.current.isDockedLayout).toBe(true);
    expect(result.current.panelSize).toEqual({ width: 400, height: 1000 });

    act(() => result.current.togglePanelDock('right'));
    expect(result.current.panelDockSide).toBe('none');
    expect(result.current.isPanelMaximized).toBe(true);
  });

  it('ignores maximize while docked', () => {
    const { result } = setup();
    act(() => result.current.togglePanelDock('left'));
    act(() => result.current.togglePanelMaximize());
    expect(result.current.isPanelMaximized).toBe(false);
  });

  it('reports no dock while closed or on the overlay shell', () => {
    const closed = setup({ isOpen: false, initialEndoUiState: { ...floating, dockSide: 'left' } as never });
    expect(closed.result.current.effectiveDockSide).toBe('none');
    const overlay = setup({ isOverlayShell: true, initialEndoUiState: { ...floating, dockSide: 'left' } as never });
    expect(overlay.result.current.effectiveDockSide).toBe('none');
  });

  it('drags the floating window, measured from the right edge, inside the viewport', () => {
    const { result } = setup();
    act(() => result.current.handleMouseDown(mouseDown(1000, 200)));
    expect(result.current.isDragging).toBe(true);
    act(() => moveMouse(900, 260));
    expect(result.current.panelPos).toEqual({ x: 124, y: 150 });
    act(() => moveMouse(-5000, -5000));
    expect(result.current.panelPos).toEqual({ x: 1600 - 420 - 10, y: 10 });
    act(() => releaseMouse());
    expect(result.current.isDragging).toBe(false);
  });

  it('does not start a drag from a button, on the overlay shell, or while maximized', () => {
    const { result } = setup();
    act(() => result.current.handleMouseDown(mouseDown(1000, 200, document.createElement('button'))));
    expect(result.current.isDragging).toBe(false);

    const overlay = setup({ isOverlayShell: true });
    act(() => overlay.result.current.handleMouseDown(mouseDown(1000, 200)));
    expect(overlay.result.current.isDragging).toBe(false);

    act(() => result.current.togglePanelMaximize());
    act(() => result.current.handleMouseDown(mouseDown(1000, 200)));
    expect(result.current.isDragging).toBe(false);
  });

  it('resizes the floating window with the minimum width as a floor', () => {
    const { result } = setup();
    act(() => result.current.handleResizeMouseDown(mouseDown(500, 500)));
    expect(result.current.isResizing).toBe(true);
    act(() => moveMouse(0, 600));
    expect(result.current.panelSize).toEqual({ width: PANEL_MIN_WIDTH, height: 700 });
    act(() => releaseMouse());
    expect(result.current.isResizing).toBe(false);
  });

  it('resizes a right dock by dragging left and stores the width on release', () => {
    const { result } = setup();
    act(() => result.current.togglePanelDock('right'));
    act(() => result.current.handleDockResizeMouseDown(mouseDown(1200, 500)));
    expect(result.current.isDockResizing).toBe(true);
    act(() => moveMouse(1150, 500));
    expect(result.current.panelSize.width).toBe(450);
    act(() => releaseMouse());
    expect(result.current.isDockResizing).toBe(false);
    expect(dock.persistEndoDockWidth).toHaveBeenCalledWith(450);
  });
});
