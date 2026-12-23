import React from 'react';

const FIELD_SELECTOR = [
  'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="file"]):not([readonly]):not([role="combobox"])',
  'textarea:not([readonly])',
].join(',');

const TABBABLE_SELECTOR = [
  'a[href]',
  'button',
  'input:not([type="hidden"])',
  'select',
  'textarea',
  '[tabindex]',
  '[contenteditable="true"]',
].join(',');

function isReachable(element: HTMLElement): boolean {
  return !element.matches(':disabled')
    && element.closest('[aria-hidden="true"], [inert], [hidden]') == null
    && (typeof element.checkVisibility !== 'function' || element.checkVisibility());
}

function findReachable(panel: HTMLElement, selector: string): HTMLElement[] {
  return Array.from(panel.querySelectorAll<HTMLElement>(selector)).filter(isReachable);
}

export type UseDialogFocusOptions = {
  enabled: boolean;
  /** Focus the first text field. Off on phones, where it would open the on-screen keyboard. */
  focusFirstField: boolean;
};

/**
 * Focus contract of a modal dialog: focus enters on open (a child's own `autoFocus` wins, then the
 * first text field, then the panel), Tab stays inside, and closing returns focus to the opener.
 */
export function useDialogFocus(
  panelRef: React.RefObject<HTMLDivElement | null>,
  { enabled, focusFirstField }: UseDialogFocusOptions,
): (event: React.KeyboardEvent<HTMLDivElement>) => void {
  const openerRef = React.useRef<HTMLElement | null>(null);
  const lastOutsideRef = React.useRef<HTMLElement | null>(null);
  const focusFirstFieldRef = React.useRef(focusFirstField);
  focusFirstFieldRef.current = focusFirstField;

  // During render an `autoFocus` child has not taken focus yet, so this is still the opener.
  if (!enabled && typeof document !== 'undefined') {
    lastOutsideRef.current = null;
  } else if (enabled && lastOutsideRef.current == null && typeof document !== 'undefined') {
    lastOutsideRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }

  React.useEffect(() => {
    const panel = panelRef.current;
    if (!enabled || !panel) {
      return;
    }

    openerRef.current = lastOutsideRef.current;
    let entered: Element | null = null;
    const enter = () => {
      const field = focusFirstFieldRef.current ? findReachable(panel, FIELD_SELECTOR)[0] : undefined;
      (field ?? panel).focus({ preventScroll: true });
      entered = document.activeElement;
    };
    if (!panel.contains(document.activeElement)) {
      enter();
    } else {
      entered = document.activeElement;
    }

    // Lazy content: a form can mount after the dialog, and a lazy field replaces its placeholder,
    // which drops the focus to <body>. Follow it until the person starts using the dialog.
    const observer = new MutationObserver(() => {
      const active = document.activeElement;
      const lost = entered != null && !entered.isConnected && (active == null || active === document.body);
      const waitingOnPanel = active === panel && focusFirstFieldRef.current;
      if (lost || waitingOnPanel) {
        enter();
      }
    });
    observer.observe(panel, { childList: true, subtree: true });
    const stopFollowing = () => observer.disconnect();
    panel.addEventListener('keydown', stopFollowing, true);
    panel.addEventListener('pointerdown', stopFollowing, true);

    return () => {
      stopFollowing();
      panel.removeEventListener('keydown', stopFollowing, true);
      panel.removeEventListener('pointerdown', stopFollowing, true);
      const opener = openerRef.current;
      const active = document.activeElement;
      if (opener?.isConnected && (active == null || active === document.body)) {
        opener.focus({ preventScroll: true });
      }
    };
  }, [enabled, panelRef]);

  return React.useCallback((event: React.KeyboardEvent<HTMLDivElement>) => {
    const panel = panelRef.current;
    // Portaled children (menus, nested dialogs) bubble through React but are not inside the panel.
    if (event.key !== 'Tab' || event.defaultPrevented || !panel || !panel.contains(event.target as Node)) {
      return;
    }

    const tabbable = findReachable(panel, TABBABLE_SELECTOR).filter((element) => element.tabIndex >= 0);
    if (tabbable.length === 0) {
      event.preventDefault();
      return;
    }

    const first = tabbable[0];
    const last = tabbable[tabbable.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === panel)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }, [panelRef]);
}
