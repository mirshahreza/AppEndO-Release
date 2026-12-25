import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { CultureProvider } from '../../core/culture/CultureContext';
import { resolveCultureFromPathname } from '../../core/culture/CultureUrlResolver';
import { registerAuthFailureListener } from '../api/client';
import { registerReauthPrompt } from '../api/reauthGate';

// Loaded when it is needed: it carries the form kit.
const ReauthDialog = React.lazy(() => import('./ReauthDialog').then((m) => ({ default: m.ReauthDialog })));

/** #327 — mounted once in the app shell. Every request that needs a recent sign-in opens this one dialog. */
export const ReauthDialogHost: React.FC = () => {
  const [isOpen, setIsOpen] = useState(false);
  const { pathname } = useLocation();
  const settleRef = useRef<((confirmed: boolean) => void) | null>(null);

  const finish = useCallback((confirmed: boolean) => {
    settleRef.current?.(confirmed);
    settleRef.current = null;
    setIsOpen(false);
  }, []);

  useEffect(() => {
    const unregister = registerReauthPrompt(() => new Promise<boolean>((resolve) => {
      settleRef.current = resolve;
      setIsOpen(true);
    }));
    const stopListening = registerAuthFailureListener(() => finish(false));
    return () => {
      unregister();
      stopListening();
      finish(false);
    };
  }, [finish]);

  return isOpen ? (
    // The host sits outside the routes, so the page's culture does not reach it.
    <CultureProvider cultureId={resolveCultureFromPathname(pathname).cultureId}>
      <React.Suspense fallback={null}>
        <ReauthDialog onCancel={() => finish(false)} onConfirmed={() => finish(true)} />
      </React.Suspense>
    </CultureProvider>
  ) : null;
};
