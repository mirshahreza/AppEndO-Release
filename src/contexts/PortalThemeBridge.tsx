import { useEffect } from 'react';
import { useOptionalPortal } from '../app/platform/PortalContext';
import { STUDIO_PORTAL_SEGMENT } from '../shared/api/contracts/platform/mountConstants';
import { usePortalThemeQuery } from '../shared/api/queries/portalTheme';
import { readStoredPortalColorMode, rememberPortalColorMode, setPinnedColorMode } from '../shared/theme/colorMode';
import { setActivePortalTheme } from '../shared/theme/portalThemeRuntime';
import { useAuth } from './AuthContext';

/**
 * Publishes the theme of the portal on screen (#116 step 5c-2). Studio has none: there the
 * user's own accent and the platform skin apply. ThemePresetRuntimeBridge paints it.
 */
export const PortalThemeBridge = (): null => {
  const portal = useOptionalPortal()?.portalSegment ?? STUDIO_PORTAL_SEGMENT;
  const { isAuthenticated } = useAuth();
  const isPortal = portal !== STUDIO_PORTAL_SEGMENT;
  const query = usePortalThemeQuery(portal, { enabled: isPortal && isAuthenticated });
  const view = isPortal ? query.data : undefined;

  useEffect(() => {
    if (!view?.theme || !view.resolvedTokens) {
      setActivePortalTheme(null);
      return undefined;
    }
    setActivePortalTheme({
      portal: view.portal,
      accentHex: view.theme.accentHex,
      tokens: view.resolvedTokens,
    });
    return () => setActivePortalTheme(null);
  }, [view]);

  // The admin's pinned color mode wins over the personal one inside the portal (#116 step 7b). Until the
  // theme answers, the pin remembered on this device keeps the first paint.
  useEffect(() => {
    if (!isPortal) {
      setPinnedColorMode(null);
      return;
    }
    if (!view || view.portal !== portal) {
      setPinnedColorMode(readStoredPortalColorMode(portal));
      return;
    }
    const pin = view.theme?.colorMode ?? null;
    rememberPortalColorMode(portal, pin);
    setPinnedColorMode(pin);
  }, [isPortal, portal, view]);

  useEffect(() => () => setPinnedColorMode(null), []);

  return null;
};
