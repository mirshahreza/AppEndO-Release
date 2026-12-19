import type { MouseEvent as ReactMouseEvent } from 'react';

type AnchorPointerEvent = Pick<
  ReactMouseEvent<HTMLElement>,
  'defaultPrevented' | 'button' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey'
>;

/** Let the browser handle new tab / new window when the user uses modified primary clicks. */
export const shouldDeferShellAnchorNavigationToBrowser = (
  event: AnchorPointerEvent,
): boolean => (
  event.defaultPrevented
  || event.button !== 0
  || event.metaKey
  || event.ctrlKey
  || event.shiftKey
  || event.altKey
);