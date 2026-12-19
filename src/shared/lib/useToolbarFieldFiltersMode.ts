import { useCallback, useEffect, useState } from 'react';

const readStoredMode = (storagePrefix: string, storageKey: string): boolean => {
  if (typeof window === 'undefined') {
    return false;
  }
  try {
    return window.localStorage.getItem(`${storagePrefix}${storageKey}`) === '1';
  } catch {
    return false;
  }
};

const writeStoredMode = (storagePrefix: string, storageKey: string, active: boolean): void => {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    if (active) {
      window.localStorage.setItem(`${storagePrefix}${storageKey}`, '1');
    } else {
      window.localStorage.removeItem(`${storagePrefix}${storageKey}`);
    }
  } catch {
    // ignore quota / private mode
  }
};

/** Persists toolbar field-by-field filter mode in localStorage (per storageKey). */
export function useToolbarFieldFiltersMode(
  storageKey: string,
  storagePrefix: string,
  onModeDeactivated?: () => void,
): {
  fieldFiltersVisible: boolean;
  setFieldFiltersVisible: (next: boolean) => void;
  toggleFieldFilters: () => void;
} {
  const [fieldFiltersVisible, setFieldFiltersVisibleState] = useState(
    () => readStoredMode(storagePrefix, storageKey),
  );

  useEffect(() => {
    setFieldFiltersVisibleState(readStoredMode(storagePrefix, storageKey));
  }, [storageKey, storagePrefix]);

  const setFieldFiltersVisible = useCallback((next: boolean) => {
    setFieldFiltersVisibleState(next);
    writeStoredMode(storagePrefix, storageKey, next);
    if (!next) {
      onModeDeactivated?.();
    }
  }, [onModeDeactivated, storageKey, storagePrefix]);

  const toggleFieldFilters = useCallback(() => {
    setFieldFiltersVisible(!fieldFiltersVisible);
  }, [fieldFiltersVisible, setFieldFiltersVisible]);

  return {
    fieldFiltersVisible,
    setFieldFiltersVisible,
    toggleFieldFilters,
  };
}