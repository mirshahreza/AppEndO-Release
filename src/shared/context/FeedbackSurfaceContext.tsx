import React, {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { FeedbackSurfaceKind } from '../api/contracts/feedback/types';

type FeedbackSurfaceFrame = {
  kind: FeedbackSurfaceKind;
  surfaceKey: string;
  surfaceLabel?: string;
  pageKey?: string | null;
};

type FeedbackSurfaceContextValue = {
  active: FeedbackSurfaceFrame | null;
  pushSurface: (frame: FeedbackSurfaceFrame) => () => void;
};

const FeedbackSurfaceContext = createContext<FeedbackSurfaceContextValue | null>(null);

type FeedbackSurfaceProviderProps = {
  children: React.ReactNode;
  defaultPageKey?: string | null;
};

export function FeedbackSurfaceProvider({
  children,
  defaultPageKey = null,
}: FeedbackSurfaceProviderProps): React.ReactElement {
  const [stack, setStack] = useState<FeedbackSurfaceFrame[]>([]);
  const routeFrame = useMemo((): FeedbackSurfaceFrame | null => {
    const pageKey = defaultPageKey?.trim() || null;
    if (!pageKey) return null;
    return {
      kind: 'route',
      surfaceKey: `route:${pageKey}`,
      surfaceLabel: pageKey,
      pageKey,
    };
  }, [defaultPageKey]);

  const pushSurface = useCallback((frame: FeedbackSurfaceFrame) => {
    setStack((current) => [...current, frame]);
    return () => {
      setStack((current) => current.filter((entry) => entry !== frame));
    };
  }, []);

  const active = stack.length > 0 ? stack[stack.length - 1]! : routeFrame;

  const value = useMemo(
    () => ({ active, pushSurface }),
    [active, pushSurface],
  );

  return (
    <FeedbackSurfaceContext.Provider value={value}>
      {children}
    </FeedbackSurfaceContext.Provider>
  );
}

export function useOptionalFeedbackSurface(): FeedbackSurfaceFrame | null {
  return useContext(FeedbackSurfaceContext)?.active ?? null;
}

function useFeedbackSurfaceStack(): FeedbackSurfaceContextValue['pushSurface'] {
  const ctx = useContext(FeedbackSurfaceContext);
  const noop = useRef(() => () => {}).current;
  return ctx?.pushSurface ?? noop;
}

/**
 * Window chrome feedback reads this in the same commit as the dialog header
 * (before `DialogFeedbackSurfaceEffect` pushes onto the async stack).
 */
const DialogFeedbackChromeSurfaceContext = createContext<string | null>(null);

export function DialogFeedbackChromeSurfaceProvider({
  surfaceKey,
  children,
}: {
  surfaceKey: string | null;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <DialogFeedbackChromeSurfaceContext.Provider value={surfaceKey}>
      {children}
    </DialogFeedbackChromeSurfaceContext.Provider>
  );
}

export function useOptionalDialogFeedbackChromeSurfaceKey(): string | null {
  return useContext(DialogFeedbackChromeSurfaceContext);
}

export function DialogFeedbackSurfaceEffect({
  enabled,
  surfaceKey,
  surfaceLabel,
  pageKey,
}: {
  enabled: boolean;
  surfaceKey: string;
  surfaceLabel?: string;
  pageKey?: string | null;
}): null {
  const pushSurface = useFeedbackSurfaceStack();
  useLayoutEffect(() => {
    if (!enabled || !surfaceKey.trim()) return undefined;
    return pushSurface({
      kind: 'modal',
      surfaceKey: surfaceKey.trim(),
      surfaceLabel,
      pageKey: pageKey ?? null,
    });
  }, [enabled, pageKey, pushSurface, surfaceKey, surfaceLabel]);
  return null;
}