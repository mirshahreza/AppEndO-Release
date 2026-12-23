import React, { useLayoutEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { normalizeProfilePath } from '../../../shared/lib/pageLoadProfile/normalizeProfilePath';
import {
  ensurePageLoadProfileCapture,
  setPageLoadProfilePageKey,
  setPageLoadProfilingEnabled,
} from '../../../shared/lib/pageLoadProfile/store';
import { useStudioToolsGate } from '../hooks/useStudioToolsGate';

export const PageLoadProfilePageKeyBridge: React.FC<{ pageKey?: string | null }> = ({ pageKey }) => {
  const gate = useStudioToolsGate('pageLoadProfile');
  const { pathname } = useLocation();
  const normalizedPath = normalizeProfilePath(pathname);

  useLayoutEffect(() => {
    if (!gate) {
      setPageLoadProfilingEnabled(false);
      return;
    }
    setPageLoadProfilingEnabled(true);
  }, [gate]);

  useLayoutEffect(() => {
    if (!gate) {
      return;
    }
    setPageLoadProfilePageKey(pageKey ?? null);
    ensurePageLoadProfileCapture(normalizedPath);
  }, [gate, normalizedPath, pageKey]);

  return null;
};