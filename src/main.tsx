import '@vitejs/plugin-react/preamble';
import {StrictMode} from 'react';
import * as React from 'react';
import * as ReactJSXRuntime from 'react/jsx-runtime';
import * as ReactRouterDOM from 'react-router-dom';
import {createRoot} from 'react-dom/client';
import { installPackageUiRuntimeGlobals } from './core/packages/packageUiRuntimeGlobals';
import {QueryClientProvider} from '@tanstack/react-query';
import { runPackageClientBootModules } from './app/platform/installedClientVerticals';
import App from './App.tsx';
import {GlobalApiErrorToast} from './shared/api/GlobalApiErrorToast';
import {queryClient} from './shared/api/queryClient';
import './index.css';
import { bootstrapAccentTheme } from './contexts/AccentThemeContext';
import { PwaManager } from './components/PwaManager';
import { installFreezeWatchdog } from './shared/lib/freezeWatchdog';
import { installPageSpeedReporter } from './shared/lib/pageSpeedReporter';

bootstrapAccentTheme();
if (import.meta.env.DEV && typeof sessionStorage !== 'undefined') {
  sessionStorage.setItem('appendo-dev-tab-warm', '1');
}
installPackageUiRuntimeGlobals({
  React, ReactJSXRuntime, ReactRouterDOM,
  AppInternalModules: {},
});

const setupGlobalScrollActivityState = (): void => {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return;
  }

  // Only the scrolled area is marked: a mark on the document makes the browser restyle every element (#326).
  const clearTimers = new WeakMap<Element, number>();

  const markScrolling = (event: Event): void => {
    const area = event.target instanceof Element ? event.target : document.documentElement;
    const pending = clearTimers.get(area);
    if (pending === undefined) area.setAttribute('data-scrolling', '');
    else window.clearTimeout(pending);
    clearTimers.set(area, window.setTimeout(() => {
      area.removeAttribute('data-scrolling');
      clearTimers.delete(area);
    }, 180));
  };

  window.addEventListener('scroll', markScrolling, { capture: true, passive: true });
};

setupGlobalScrollActivityState();
installFreezeWatchdog();
installPageSpeedReporter();

// A package's client code (portal, shell identity, grid cells) must be registered before the first
// render (#163). The build target has no top-level await, so render once the boot modules ran.
void runPackageClientBootModules().finally(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <App />
        <GlobalApiErrorToast />
        <PwaManager />
      </QueryClientProvider>
    </StrictMode>,
  );
});
