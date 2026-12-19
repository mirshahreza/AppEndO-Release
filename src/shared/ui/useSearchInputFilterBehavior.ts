import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { DEFAULT_LIST_SEARCH_DEBOUNCE_MS, useDebouncedValue } from '../lib/useDebouncedValue';

export type SearchInputFilterBehaviorOptions = {
  value: string;
  onChange: (value: string) => void;
  debounceMs?: number;
  minFilterLength?: number;
};

const resolveFilterValue = (raw: string, minFilterLength: number): string => {
  if (raw.length === 0) {
    return '';
  }
  if (minFilterLength > 0 && raw.length < minFilterLength) {
    return '';
  }
  return raw;
};

export const useSearchInputFilterBehavior = ({
  value,
  onChange,
  debounceMs = DEFAULT_LIST_SEARCH_DEBOUNCE_MS,
  minFilterLength = 0,
}: SearchInputFilterBehaviorOptions) => {
  const [draft, setDraft] = useState(value);
  const lastExternalValueRef = useRef(value);
  const lastEmittedRef = useRef<string | null>(value);
  const isFocusedRef = useRef(false);

  useEffect(() => {
    if (isFocusedRef.current) {
      return;
    }
    if (value !== lastExternalValueRef.current) {
      lastExternalValueRef.current = value;
      lastEmittedRef.current = value;
      setDraft(value);
    }
  }, [value]);

  const debouncedDraft = useDebouncedValue(draft, debounceMs);

  const commitFilter = useCallback((nextDraft: string) => {
    const filterValue = resolveFilterValue(nextDraft, minFilterLength);
    if (lastEmittedRef.current === filterValue) {
      return;
    }
    lastEmittedRef.current = filterValue;
    lastExternalValueRef.current = filterValue;
    onChange(filterValue);
  }, [minFilterLength, onChange]);

  useEffect(() => {
    commitFilter(debouncedDraft);
  }, [commitFilter, debouncedDraft]);

  const handleDraftChange = useCallback((next: string) => {
    setDraft(next);
  }, []);

  const flushFilterNow = useCallback(() => {
    const filterValue = resolveFilterValue(draft, 0);
    if (lastEmittedRef.current === filterValue) {
      return;
    }
    lastEmittedRef.current = filterValue;
    lastExternalValueRef.current = filterValue;
    onChange(filterValue);
  }, [draft, onChange]);

  const handleKeyDown = useCallback((event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      flushFilterNow();
    }
  }, [flushFilterNow]);

  const handleFocus = useCallback(() => {
    isFocusedRef.current = true;
  }, []);

  const handleBlur = useCallback(() => {
    isFocusedRef.current = false;
    if (value !== draft) {
      lastExternalValueRef.current = value;
      lastEmittedRef.current = value;
      setDraft(value);
    }
  }, [draft, value]);

  const clearDraft = useCallback(() => {
    setDraft('');
    commitFilter('');
  }, [commitFilter]);

  const focusInput = useCallback((container: HTMLElement | null) => {
    container?.querySelector('input')?.focus();
  }, []);

  return {
    draft,
    handleDraftChange,
    handleKeyDown,
    handleFocus,
    handleBlur,
    clearDraft,
    focusInput,
  };
};