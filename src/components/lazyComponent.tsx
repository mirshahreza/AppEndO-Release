import React, { createContext, createElement, Suspense, useContext, useLayoutEffect, useReducer, useState, type ComponentType, type ReactNode } from 'react';

const LazyFallbackContext = createContext<ReactNode>(null);

/** What shows while a `lazyComponent` (or a plain `React.lazy` one) below it loads. */
export const LazyBoundary: React.FC<{ fallback: ReactNode; children: ReactNode }> = ({ fallback, children }) => (
  <LazyFallbackContext.Provider value={fallback}>
    <Suspense fallback={fallback}>{children}</Suspense>
  </LazyFallbackContext.Provider>
);

/**
 * `React.lazy` for the steps between a click (or the first open) and the page: shells, pages and the
 * providers around them. React holds a Suspense result back until 300 ms after the last fallback
 * appeared, so with `React.lazy` a page that arrived in 100 ms still waited, once per nested step.
 * This one draws the component as soon as its code is here. Use it under a `LazyBoundary`.
 */
export function lazyComponent<P = unknown>(load: () => Promise<ComponentType<P>>): ComponentType<P> {
  let Loaded: ComponentType<P> | null = null;

  return function LazyComponent(props: P) {
    const fallback = useContext(LazyFallbackContext);
    const [failure, setFailure] = useState<{ reason: unknown } | null>(null);
    const [, redraw] = useReducer((count: number) => count + 1, 0);
    const waiting = Loaded === null;

    useLayoutEffect(() => {
      if (!waiting) return undefined;
      if (Loaded) {
        redraw();
        return undefined;
      }
      let mounted = true;
      load().then(
        (component) => {
          // Without this check a wrong export name would leave the loader up for good.
          if (!component) throw new Error('Lazy component was not found in its module.');
          Loaded = component;
          if (mounted) redraw();
        },
      ).catch(
        (reason: unknown) => {
          if (mounted) setFailure({ reason });
        },
      );
      return () => {
        mounted = false;
      };
    }, [waiting]);

    // The nearest error boundary shows it; mounting again tries again.
    if (failure) throw failure.reason;
    return Loaded ? createElement(Loaded as ComponentType<object>, props as object) : <>{fallback}</>;
  };
}
