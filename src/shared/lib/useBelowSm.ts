import { useSyncExternalStore } from 'react';

const BELOW_SM_QUERY = '(max-width: 639px)';

const queryList = (): MediaQueryList | null => (
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(BELOW_SM_QUERY) : null
);

const subscribe = (onChange: () => void): (() => void) => {
  const media = queryList();
  media?.addEventListener('change', onChange);
  return () => media?.removeEventListener('change', onChange);
};

/** True under Tailwind's `sm` width, for layouts that must swap their markup instead of only their classes. */
export const useBelowSm = (): boolean => useSyncExternalStore(subscribe, () => queryList()?.matches ?? false, () => false);
