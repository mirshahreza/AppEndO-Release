import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ENDO_DOCK_WIDTH_PX,
  clampEndoDockWidth,
  persistEndoDockWidth,
  readStoredEndoDockWidth,
  type EndoDockSide,
} from '../../shared/ui/endoDock';
import { persistEndoUiState, type resolveInitialEndoUiState } from '../../shared/ui/endoPreferences';
import {
  getDefaultPanelHeight,
  getMaximizedPanelBounds,
  PANEL_DEFAULT_WIDTH,
  PANEL_MAX_WIDTH,
  PANEL_MIN_HEIGHT,
  PANEL_MIN_WIDTH,
} from './endoPanelChrome';

type InitialEndoUiState = ReturnType<typeof resolveInitialEndoUiState>;

type UseEndoPanelLayoutArgs = {
  isOpen: boolean;
  /** Compact viewport: the panel is a full overlay and cannot be dragged, resized or docked. */
  isOverlayShell: boolean;
  /** Persisted together with the layout so the open chat survives a reload. */
  activeSessionId: number | null;
  initialEndoUiState: InitialEndoUiState;
};

/**
 * Window geometry of the EndO panel: floating position and size, maximize, docking to the
 * left or right edge, and the mouse handlers that drag and resize it. Persists the layout.
 * Moved unchanged out of EndoPanel.tsx.
 */
export function useEndoPanelLayout({
  isOpen,
  isOverlayShell,
  activeSessionId,
  initialEndoUiState,
}: UseEndoPanelLayoutArgs) {
  const [isPanelMaximized, setIsPanelMaximized] = useState(initialEndoUiState.isMaximized);
  const [panelDockSide, setPanelDockSide] = useState<EndoDockSide>(initialEndoUiState.dockSide);
  const [dockWidth, setDockWidth] = useState(() => readStoredEndoDockWidth());
  const isSideDocked = panelDockSide !== 'none';
  const [panelPos, setPanelPos] = useState(() => initialEndoUiState.panelPos);
  const [panelSize, setPanelSize] = useState(() => initialEndoUiState.panelSize);
  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const [isDockResizing, setIsDockResizing] = useState(false);
  const preMaximizePanelStateRef = useRef<{
    pos: { x: number; y: number };
    size: { width: number; height: number };
  } | null>(null);
  const preDockPanelStateRef = useRef<{
    pos: { x: number; y: number };
    size: { width: number; height: number };
    wasMaximized: boolean;
  } | null>(null);
  const dragStartRef = useRef({ mouseX: 0, mouseY: 0, right: 24, top: 90 });
  const resizeStartRef = useRef({
    mouseX: 0,
    mouseY: 0,
    width: PANEL_DEFAULT_WIDTH,
    height: getDefaultPanelHeight(),
    right: 24,
    top: 90,
  });
  const dockResizeStartRef = useRef({
    mouseX: 0,
    width: ENDO_DOCK_WIDTH_PX,
  });
  const dockWidthRef = useRef(dockWidth);
  const hasAppliedOpenLayoutRef = useRef(false);

  useEffect(() => {
    dockWidthRef.current = dockWidth;
  }, [dockWidth]);

  const effectiveDockWidth = useMemo(() => dockWidth, [dockWidth]);

  const effectiveDockSide = useMemo<EndoDockSide>(() => {
    if (!isOpen || isOverlayShell) return 'none';
    return panelDockSide;
  }, [isOpen, isOverlayShell, panelDockSide]);

  const isDockedLayout = effectiveDockSide !== 'none';
  const applyMaximizedPanelBounds = useCallback(() => {
    const bounds = getMaximizedPanelBounds();
    setPanelPos({ x: bounds.x, y: bounds.y });
    setPanelSize({ width: bounds.width, height: bounds.height });
  }, []);

  const applyDockedPanelBounds = useCallback(() => {
    setPanelSize({ width: dockWidthRef.current, height: window.innerHeight });
  }, []);

  const restorePreDockPanelState = useCallback(() => {
    const saved = preDockPanelStateRef.current;
    if (saved) {
      setPanelPos(saved.pos);
      setPanelSize(saved.size);
      if (saved.wasMaximized) {
        setIsPanelMaximized(true);
        applyMaximizedPanelBounds();
      }
    }
    preDockPanelStateRef.current = null;
    setPanelDockSide('none');
  }, [applyMaximizedPanelBounds]);

  const togglePanelDock = useCallback((side: 'left' | 'right') => {
    if (panelDockSide === side) {
      restorePreDockPanelState();
      return;
    }

    if (panelDockSide === 'none') {
      preDockPanelStateRef.current = {
        pos: { ...panelPos },
        size: { ...panelSize },
        wasMaximized: isPanelMaximized,
      };
      if (isPanelMaximized) {
        setIsPanelMaximized(false);
        preMaximizePanelStateRef.current = null;
      }
    }

    setPanelDockSide(side);
    applyDockedPanelBounds();
  }, [
    applyDockedPanelBounds,
    isPanelMaximized,
    panelDockSide,
    panelPos,
    panelSize,
    restorePreDockPanelState,
  ]);

  const togglePanelMaximize = useCallback(() => {
    if (isSideDocked) return;

    if (isPanelMaximized) {
      const saved = preMaximizePanelStateRef.current;
      if (saved) {
        setPanelPos(saved.pos);
        setPanelSize(saved.size);
      }
      preMaximizePanelStateRef.current = null;
      setIsPanelMaximized(false);
      return;
    }

    preMaximizePanelStateRef.current = {
      pos: { ...panelPos },
      size: { ...panelSize },
    };
    setIsPanelMaximized(true);
    applyMaximizedPanelBounds();
  }, [applyMaximizedPanelBounds, isPanelMaximized, isSideDocked, panelPos, panelSize]);
  useEffect(() => {
    if (!isPanelMaximized) return;

    const handleResize = () => {
      applyMaximizedPanelBounds();
    };

    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
    };
  }, [applyMaximizedPanelBounds, isPanelMaximized]);
  useEffect(() => {
    if (!isOpen || !isDockedLayout) return;

    const handleResize = () => {
      setPanelSize((size) => ({ ...size, width: dockWidthRef.current, height: window.innerHeight }));
    };

    window.addEventListener('resize', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
    };
  }, [isDockedLayout, isOpen]);

  useEffect(() => {
    if (!isOpen) {
      hasAppliedOpenLayoutRef.current = false;
      preDockPanelStateRef.current = null;
      return;
    }

    if (hasAppliedOpenLayoutRef.current) return;
    hasAppliedOpenLayoutRef.current = true;

    if (isOverlayShell) return;

    if (panelDockSide !== 'none') {
      applyDockedPanelBounds();
      return;
    }

    if (isPanelMaximized) {
      applyMaximizedPanelBounds();
    }
  }, [
    applyDockedPanelBounds,
    applyMaximizedPanelBounds,
    isOverlayShell,
    isOpen,
    isPanelMaximized,
    panelDockSide,
  ]);

  useEffect(() => {
    persistEndoUiState({
      dockSide: panelDockSide,
      panelPos,
      panelSize,
      isMaximized: isPanelMaximized,
      activeSessionId,
    });
  }, [activeSessionId, isPanelMaximized, panelDockSide, panelPos, panelSize]);

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isOverlayShell || isSideDocked) {
      return;
    }
    const target = e.target as HTMLElement;
    if (target.closest('input, select, button, textarea, option, svg, label, p, h3, [data-panel-resize], [data-panel-dock-resize], [data-chat-title], [data-chat-message], [data-chat-message-menu], [data-chat-handoff], [data-chat-context], [data-panel-maximize], [data-panel-dock]')) {
      return;
    }
    if (isPanelMaximized || isSideDocked) return;
    e.preventDefault();
    setIsDragging(true);
    dragStartRef.current = {
      mouseX: e.clientX,
      mouseY: e.clientY,
      right: panelPos.x,
      top: panelPos.y,
    };
  };

  useEffect(() => {
    if (!isDragging) return;

    const handleMouseMove = (e: MouseEvent) => {
      const deltaX = dragStartRef.current.mouseX - e.clientX;
      const deltaY = e.clientY - dragStartRef.current.mouseY;

      const newRight = Math.max(10, Math.min(window.innerWidth - panelSize.width - 10, dragStartRef.current.right + deltaX));
      const newTop = Math.max(10, Math.min(window.innerHeight - 120, dragStartRef.current.top + deltaY));

      setPanelPos({ x: newRight, y: newTop });
    };

    const handleMouseUp = () => {
      setIsDragging(false);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDragging, panelSize.width]);

  const handleResizeMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isOverlayShell || isSideDocked) {
      return;
    }
    if (isPanelMaximized) return;
    e.preventDefault();
    e.stopPropagation();
    setIsResizing(true);
    resizeStartRef.current = {
      mouseX: e.clientX,
      mouseY: e.clientY,
      width: panelSize.width,
      height: panelSize.height,
      right: panelPos.x,
      top: panelPos.y,
    };
  };

  useEffect(() => {
    if (!isResizing) return;

    const handleMouseMove = (e: MouseEvent) => {
      const deltaX = e.clientX - resizeStartRef.current.mouseX;
      const deltaY = e.clientY - resizeStartRef.current.mouseY;

      const maxHeight = window.innerHeight - resizeStartRef.current.top - 10;
      const newWidth = Math.max(PANEL_MIN_WIDTH, Math.min(PANEL_MAX_WIDTH, resizeStartRef.current.width + deltaX));
      const widthDelta = newWidth - resizeStartRef.current.width;
      const newRight = Math.max(
        10,
        Math.min(window.innerWidth - newWidth - 10, resizeStartRef.current.right - widthDelta),
      );
      const newHeight = Math.max(PANEL_MIN_HEIGHT, Math.min(maxHeight, resizeStartRef.current.height + deltaY));

      setPanelSize({ width: newWidth, height: newHeight });
      setPanelPos((pos) => ({ ...pos, x: newRight }));
    };

    const handleMouseUp = () => {
      setIsResizing(false);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isResizing]);

  const handleDockResizeMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDockedLayout) return;
    e.preventDefault();
    e.stopPropagation();
    setIsDockResizing(true);
    dockResizeStartRef.current = {
      mouseX: e.clientX,
      width: dockWidthRef.current,
    };
  };

  useEffect(() => {
    if (!isDockResizing) return;

    const handleMouseMove = (e: MouseEvent) => {
      const delta = effectiveDockSide === 'right'
        ? dockResizeStartRef.current.mouseX - e.clientX
        : e.clientX - dockResizeStartRef.current.mouseX;
      const nextWidth = clampEndoDockWidth(dockResizeStartRef.current.width + delta);
      dockWidthRef.current = nextWidth;
      setDockWidth(nextWidth);
      setPanelSize((size) => ({ ...size, width: nextWidth }));
    };

    const handleMouseUp = () => {
      setIsDockResizing(false);
      persistEndoDockWidth(dockWidthRef.current);
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
    return () => {
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
    };
  }, [effectiveDockSide, isDockResizing]);

  return {
    isPanelMaximized,
    panelDockSide,
    isSideDocked,
    dockWidth,
    effectiveDockSide,
    effectiveDockWidth,
    isDockedLayout,
    panelPos,
    panelSize,
    isDragging,
    isResizing,
    isDockResizing,
    togglePanelDock,
    togglePanelMaximize,
    handleMouseDown,
    handleResizeMouseDown,
    handleDockResizeMouseDown,
  };
}
