import { useCallback, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  normalizeWorkspaceOverlayToken,
  parseWorkspaceOverlayFromSearchParams,
  setWorkspaceOverlayOnSearchParams,
} from './workspaceOverlayDeepLink';

type UseWorkspaceOverlayDeepLinkOptions = {
  /**
   * When false, URL is not read or written (e.g. wrong route segment). Keep it false until the
   * records a token can name are loaded: each URL token is offered to `openFromUrl` once.
   */
  enabled?: boolean;
  /** Current overlay token derived from UI state; null when no overlay should be reflected. */
  activeToken: string | null;
  /** Open the overlay described by `token` when it appears in the address bar. */
  openFromUrl: (token: string) => void | Promise<void>;
};

/**
 * Keeps `?overlay=` in sync with workspace floating panels / modal shells.
 * Path segments still own primary record identity (`…/edit/{item}`).
 *
 * One page may mount several instances (page, dialogs, a section). They share the parameter, so an
 * instance writes only when its own overlay changes and clears only a token that it showed itself.
 */
export function useWorkspaceOverlayDeepLink(options: UseWorkspaceOverlayDeepLinkOptions): void {
  const { enabled = true, activeToken, openFromUrl } = options;
  const [searchParams, setSearchParams] = useSearchParams();
  /** Last URL token this instance opened, wrote, or passed over because it belongs to another one. */
  const handledTokenRef = useRef<string | null>(null);
  /** URL token that matches (or matched) this instance's open overlay. */
  const ownedTokenRef = useRef<string | null>(null);
  const lastActiveTokenRef = useRef<string | null>(null);
  const openFromUrlRef = useRef(openFromUrl);

  openFromUrlRef.current = openFromUrl;

  const urlToken = parseWorkspaceOverlayFromSearchParams(searchParams);
  const normalizedActive = normalizeWorkspaceOverlayToken(activeToken);

  useEffect(() => {
    const writeToken = (token: string | null) => {
      handledTokenRef.current = token;
      setSearchParams(
        (current) => setWorkspaceOverlayOnSearchParams(current, token),
        { replace: true },
      );
    };

    if (!enabled) {
      if (urlToken && urlToken === ownedTokenRef.current) {
        ownedTokenRef.current = null;
        writeToken(null);
      }
      return;
    }

    const activeChanged = normalizedActive !== lastActiveTokenRef.current;
    lastActiveTokenRef.current = normalizedActive;

    if (urlToken === normalizedActive) {
      handledTokenRef.current = urlToken;
      ownedTokenRef.current = urlToken;
      return;
    }
    if (!urlToken) {
      handledTokenRef.current = null;
      ownedTokenRef.current = null;
      writeToken(normalizedActive);
      return;
    }
    if (urlToken !== handledTokenRef.current) {
      handledTokenRef.current = urlToken;
      void Promise.resolve(openFromUrlRef.current(urlToken));
      return;
    }
    if (normalizedActive) {
      if (activeChanged) {
        writeToken(normalizedActive);
      }
      return;
    }
    if (urlToken === ownedTokenRef.current) {
      ownedTokenRef.current = null;
      writeToken(null);
    }
  }, [enabled, normalizedActive, setSearchParams, urlToken]);
}

function useClearWorkspaceOverlayParam(): () => void {
  const [, setSearchParams] = useSearchParams();
  return useCallback(() => {
    setSearchParams(
      (current) => setWorkspaceOverlayOnSearchParams(current, null),
      { replace: true },
    );
  }, [setSearchParams]);
}
