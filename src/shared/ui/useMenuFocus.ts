import React from 'react';

const MENU_SELECTOR = '[role="menu"], [role="listbox"]';
const ITEM_SELECTOR = '[role^="menuitem"]:not(:disabled), [role="option"]:not(:disabled)';

type ElementRef = React.RefObject<HTMLElement | null>;

/**
 * Keyboard contract of a popup menu: focus enters on open (the selected item, else the first),
 * arrows / Home / End move, and leaving the menu puts focus back on its trigger. A context menu
 * has no trigger, so focus goes back to where it was (the text field and its selection).
 */
export function useMenuFocus(isOpen: boolean, rootRef: ElementRef, panelRefs: ReadonlyArray<ElementRef>, onLeave?: () => void): void {
  const panelRefsRef = React.useRef(panelRefs);
  panelRefsRef.current = panelRefs;
  const onLeaveRef = React.useRef(onLeave);
  onLeaveRef.current = onLeave;

  React.useEffect(() => {
    if (!isOpen) {
      return;
    }

    const findMenu = (): HTMLElement | null => {
      for (const ref of [...panelRefsRef.current, rootRef]) {
        const host = ref.current;
        const menu = host?.matches(MENU_SELECTOR) ? host : host?.querySelector<HTMLElement>(MENU_SELECTOR);
        if (menu) {
          return menu;
        }
      }
      return null;
    };
    const items = (menu: HTMLElement) => Array.from(menu.querySelectorAll<HTMLElement>(ITEM_SELECTOR));
    const focusedBefore = document.activeElement as HTMLElement | null;
    const focusTrigger = () => (rootRef.current?.querySelector<HTMLElement>('[aria-haspopup]') ?? focusedBefore)
      ?.focus({ preventScroll: true });

    // After the fixed panel got its position; a hidden element cannot take focus.
    const timer = window.setTimeout(() => {
      const menu = findMenu();
      if (!menu || menu.contains(document.activeElement)) {
        return;
      }
      const all = items(menu);
      (all.find((item) => item.getAttribute('aria-selected') === 'true') ?? all[0])?.focus({ preventScroll: true });
    }, 0);

    const handleKeyDown = (event: KeyboardEvent) => {
      const menu = findMenu();
      if (!menu?.contains(event.target as Node)) {
        return;
      }
      // Tab goes on from the trigger, not from the end of the page where a portaled menu lives.
      if (event.key === 'Tab' && onLeaveRef.current) {
        focusTrigger();
        onLeaveRef.current();
        return;
      }
      const all = items(menu);
      const index = all.indexOf(document.activeElement as HTMLElement);
      const next = {
        ArrowDown: all[(index + 1) % all.length],
        ArrowUp: all[(index <= 0 ? all.length : index) - 1],
        Home: all[0],
        End: all[all.length - 1],
      }[event.key];
      if (next) {
        event.preventDefault();
        next.focus();
      }
    };

    // Before the item's own click handler: a dialog it opens must return focus to the trigger,
    // not to a menu item that is gone by then.
    const handleClick = (event: MouseEvent) => {
      if (findMenu()?.contains((event.target as Element).closest?.(ITEM_SELECTOR) ?? null)) {
        focusTrigger();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('click', handleClick, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('click', handleClick, true);
      if (document.activeElement == null || document.activeElement === document.body) {
        focusTrigger();
      }
    };
  }, [isOpen, rootRef]);
}
