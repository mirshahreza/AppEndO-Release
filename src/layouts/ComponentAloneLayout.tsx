import React from 'react';
import { ShellRouteOutlet } from '../app/platform/ShellRouteOutlet';
import { ShellHeaderOverrideProvider } from './adminShell/ShellHeaderOverrideContext';

/**
 * Minimal built-in shell for component-alone preview routes (outlet only, no chrome).
 * Published Designer pages set the shell header, so the provider is here even though no header is drawn.
 */
export const ComponentAloneLayout: React.FC = () => (
  <ShellHeaderOverrideProvider>
    <div
      className="flex h-screen w-full flex-col overflow-hidden bg-white"
      data-testid="component-alone-layout"
    >
      <ShellRouteOutlet />
    </div>
  </ShellHeaderOverrideProvider>
);
