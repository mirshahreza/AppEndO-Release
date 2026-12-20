import { useCallback, useLayoutEffect, useRef } from 'react';
import type React from 'react';

const TOOLBAR_FOCUSABLE_SELECTOR = 'button, a[href], [role="button"], [role="switch"], [role="checkbox"]';

/** Controls that own the toolbar's roving Tab stop (menus and their items are skipped). */
export function listToolbarRovingItems(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(TOOLBAR_FOCUSABLE_SELECTOR)).filter(
    (element) =>
      !element.closest('[role="menu"]')
      && !element.hasAttribute('disabled')
      && element.getAttribute('aria-hidden') !== 'true',
  );
}

function isRightToLeft(element: HTMLElement): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  return window.getComputedStyle(element).direction === 'rtl';
}

/**
 * WAI-ARIA toolbar keyboard model: one Tab stop for the whole toolbar, arrow keys move
 * between controls (mirrored in RTL), Home and End jump to the ends.
 * Text inputs and open menus keep their own arrow keys.
 */
export function useToolbarRovingFocus<T extends HTMLElement>(enabled = true) {
  const rootRef = useRef<T | null>(null);
  const activeIndexRef = useRef(0);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) {
      return;
    }
    const items = listToolbarRovingItems(root);
    if (!enabled) {
      // Not a toolbar (fewer than 3 controls): every control keeps its own Tab stop.
      items.forEach((item) => item.removeAttribute('tabindex'));
      return;
    }
    if (items.length === 0) {
      return;
    }
    const active = Math.min(activeIndexRef.current, items.length - 1);
    items.forEach((item, index) => {
      item.tabIndex = index === active ? 0 : -1;
    });
  });

  const focusItem = useCallback((items: HTMLElement[], index: number) => {
    const target = items[index];
    if (!target) {
      return;
    }
    items.forEach((item, itemIndex) => {
      item.tabIndex = itemIndex === index ? 0 : -1;
    });
    activeIndexRef.current = index;
    target.focus();
  }, []);

  const onKeyDown = useCallback(
    (event: React.KeyboardEvent<T>) => {
      const root = rootRef.current;
      const target = event.target as HTMLElement;
      if (!root || target.closest('[role="menu"]') || target.closest('input, textarea, select, [contenteditable="true"]')) {
        return;
      }
      const items = listToolbarRovingItems(root);
      const current = items.indexOf(target);
      if (current < 0) {
        return;
      }
      const forward = isRightToLeft(root) ? 'ArrowLeft' : 'ArrowRight';
      const backward = isRightToLeft(root) ? 'ArrowRight' : 'ArrowLeft';
      let next: number | null = null;
      if (event.key === forward) {
        next = (current + 1) % items.length;
      } else if (event.key === backward) {
        next = (current - 1 + items.length) % items.length;
      } else if (event.key === 'Home') {
        next = 0;
      } else if (event.key === 'End') {
        next = items.length - 1;
      }
      if (next == null) {
        return;
      }
      event.preventDefault();
      focusItem(items, next);
    },
    [focusItem],
  );

  const onFocus = useCallback((event: React.FocusEvent<T>) => {
    const root = rootRef.current;
    if (!root) {
      return;
    }
    const index = listToolbarRovingItems(root).indexOf(event.target as HTMLElement);
    if (index >= 0) {
      activeIndexRef.current = index;
    }
  }, []);

  return { rootRef, onKeyDown, onFocus };
}
