import React, { useCallback, useLayoutEffect, useState } from 'react';
import { dismissAppBootSplash, isAppBootSplashCovering } from '../../../components/dismissAppBootSplash';
import { cn } from '../../../lib/utils';
import { ShellFormattedReveal } from './ShellFormattedReveal';
import { ShellRevealProvider } from './ShellRevealContext';

export type ShellChromeEnterProps = {
  children: React.ReactNode;
  className?: string;
  contentClassName?: string;
};

/** Dev: after first reveal in this tab, skip fullscreen cover on Vite full reload (HMR fallback). */
const DEV_SHELL_CHROME_REVEALED_KEY = 'appendo-dev-shell-chrome-revealed';

const readDevSkipChromeReveal = (): boolean =>
  import.meta.env.DEV
  && typeof window !== 'undefined'
  && window.sessionStorage.getItem(DEV_SHELL_CHROME_REVEALED_KEY) === '1';

/**
 * First shell surface: loading cover stays until chrome + first page are fully
 * formed, then one reveal. `surfaceReady` lets page enter skip a second cover.
 * `#app-boot-splash` stays up through the whole wait so the user never sees a
 * second loading style (atmosphere / embedded) in the last second. While it is up
 * the cover under it is dropped without its own crossfade; after a sign-in the
 * splash is already gone and the cover crossfades as usual.
 */
export const ShellChromeEnter: React.FC<ShellChromeEnterProps> = ({
  children,
  className,
  contentClassName,
}) => {
  const devSkipChromeReveal = readDevSkipChromeReveal();
  const [surfaceReady, setSurfaceReady] = useState(devSkipChromeReveal);
  const onReadyChange = useCallback((ready: boolean) => {
    setSurfaceReady(ready);
  }, []);
  const onRevealed = useCallback(() => {
    dismissAppBootSplash();
    if (import.meta.env.DEV) {
      window.sessionStorage.setItem(DEV_SHELL_CHROME_REVEALED_KEY, '1');
    }
  }, []);

  useLayoutEffect(() => {
    document.documentElement.removeAttribute('data-app-boot-phase');
    if (devSkipChromeReveal) {
      dismissAppBootSplash();
    }
  }, [devSkipChromeReveal]);

  return (
    <ShellRevealProvider surfaceReady={surfaceReady}>
      <div
        className={cn('flex h-full min-h-0 min-w-0 w-full flex-1 flex-col', className)}
        data-shell-chrome-enter="true"
      >
        <ShellFormattedReveal
          resetKey="shell-chrome"
          cover="fullscreen"
          className="h-full w-full overflow-hidden"
          contentClassName={cn('relative h-full w-full overflow-hidden', contentClassName)}
          enabled={!devSkipChromeReveal}
          quietMs={import.meta.env.DEV ? 60 : undefined}
          maxWaitMs={import.meta.env.DEV ? 1_200 : undefined}
          loadingMaxWaitMs={import.meta.env.DEV ? 2_500 : undefined}
          onReadyChange={onReadyChange}
          onRevealed={onRevealed}
          isHiddenByOuterCover={isAppBootSplashCovering}
        >
          {children}
        </ShellFormattedReveal>
      </div>
    </ShellRevealProvider>
  );
};

if (import.meta.hot) {
  import.meta.hot.accept();
}
