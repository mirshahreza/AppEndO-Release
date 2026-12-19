import { useCallback, useSyncExternalStore } from 'react';
import { persistEndoOpen, readStoredEndoOpen } from '../endoPreferences';

type Listener = () => void;

let isOpen = readStoredEndoOpen();
const listeners = new Set<Listener>();

const getSnapshot = (): boolean => isOpen;

const getServerSnapshot = (): boolean => false;

const subscribe = (listener: Listener): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const setEndoOpen = (open: boolean): void => {
  if (isOpen === open) return;
  isOpen = open;
  persistEndoOpen(open);
  listeners.forEach((listener) => listener());
};

/** Open the app-wide chat surface from anywhere (e.g. a contextual launch). */
export const openPersistedEndo = (): void => {
  setEndoOpen(true);
};

/** Close the app-wide chat surface on logout / session expiry. */
export const closePersistedEndoOpen = (): void => {
  setEndoOpen(false);
};

/** Test-only: re-read open state from storage and notify subscribers. */
export const resetPersistedEndoOpenForTests = (): void => {
  isOpen = readStoredEndoOpen();
  listeners.forEach((listener) => listener());
};

export function usePersistedEndoOpen(): [boolean, (open: boolean) => void] {
  const open = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  const setIsOpen = useCallback((next: boolean) => {
    setEndoOpen(next);
  }, []);

  return [open, setIsOpen];
}
