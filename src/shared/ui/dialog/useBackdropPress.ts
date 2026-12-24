import { useCallback, useRef, type MouseEvent } from 'react';

/**
 * Tells a click outside a dialog from one that only ended there. A press inside the panel can change
 * its height (a tab switches on mouse down) or drag a selection out; the browser then sends the click
 * to the backdrop, and the dialog must stay open.
 */
export const useBackdropPress = () => {
  const startedInside = useRef(false);
  // The capture phase goes from the backdrop to the panel, so the panel has the last word.
  const onBackdropMouseDownCapture = useCallback(() => { startedInside.current = false; }, []);
  const onPanelMouseDownCapture = useCallback(() => { startedInside.current = true; }, []);
  /** Wraps the backdrop's click handler. */
  const outsideOnly = useCallback((handler?: (event: MouseEvent<HTMLElement>) => void) => (event: MouseEvent<HTMLElement>) => {
    if (!startedInside.current) handler?.(event);
  }, []);
  return { onBackdropMouseDownCapture, onPanelMouseDownCapture, outsideOnly };
};
