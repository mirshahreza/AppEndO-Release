import { useEffect, useState, useSyncExternalStore, type RefObject } from 'react';

/** Page toolbars that show their own feedback entry right now. */
const visibleToolbarEntries = new Set<object>();
const listeners = new Set<() => void>();

const setToolbarEntryVisible = (token: object, visible: boolean): void => {
  if (visibleToolbarEntries.has(token) === visible) return;
  if (visible) visibleToolbarEntries.add(token);
  else visibleToolbarEntries.delete(token);
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const hasToolbarEntry = (): boolean => visibleToolbarEntries.size > 0;

/** Reports the toolbar entry while it is on screen; a toolbar hidden by CSS does not count. */
export function useReportFeedbackToolbarEntry(ref: RefObject<HTMLElement | null>, enabled: boolean): void {
  useEffect(() => {
    const element = ref.current;
    if (!enabled || !element || typeof ResizeObserver === 'undefined') return undefined;
    const token = {};
    const observer = new ResizeObserver(() => {
      setToolbarEntryVisible(token, element.getClientRects().length > 0);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      setToolbarEntryVisible(token, false);
    };
  }, [enabled, ref]);
}

const SCROLL_STEP_PX = 8;

/**
 * On phones the floating button lies over the page. It steps aside when the page toolbar already has a feedback
 * entry, and while the reader scrolls down; scrolling up or returning to the top brings it back.
 */
export function useFeedbackFabHidden(enabled: boolean, pageKey?: string | null): boolean {
  const toolbarEntry = useSyncExternalStore(subscribe, hasToolbarEntry, () => false);
  const [scrolledAway, setScrolledAway] = useState(false);
  const watchScroll = enabled && !toolbarEntry;

  useEffect(() => {
    setScrolledAway(false);
    if (!watchScroll) return undefined;
    const lastTop = new WeakMap<Element, number>();
    const onScroll = (event: Event): void => {
      const target = event.target instanceof Element ? event.target : document.scrollingElement;
      // Only the page's own scroller counts, not a small list or text box inside it.
      if (!target || target.clientHeight < window.innerHeight / 2) return;
      const top = target.scrollTop;
      const previous = lastTop.get(target) ?? 0;
      if (top > SCROLL_STEP_PX && Math.abs(top - previous) < SCROLL_STEP_PX) return;
      lastTop.set(target, top);
      setScrolledAway(top > SCROLL_STEP_PX && top > previous);
    };
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => document.removeEventListener('scroll', onScroll, { capture: true });
  }, [watchScroll, pageKey]);

  return enabled && (toolbarEntry || scrolledAway);
}
