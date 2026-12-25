import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext';
import { useClientContext } from './ClientContextContext';
import { useAccentTheme } from './AccentThemeContext';
import {
  ACCENT_THEME_CONTEXT_KEY,
  isLoginPath,
  LOGIN_ACCENT_THEME,
  parseAccentThemePreference,
  accentThemeToAttributeValue,
} from '../shared/theme/accentThemePreference';
import { STUDIO_PORTAL_SEGMENT } from '../shared/api/contracts/platform/mountConstants';
import { usePortalThemeQuery } from '../shared/api/queries/portalTheme';
import {
  persistUserAccentTheme,
  resetAccentThemeDefinitionIdCache,
} from '../shared/theme/userAccentThemePersistence';

const PERSIST_DEBOUNCE_MS = 450;

/**
 * Applies the logged-in user's saved accent theme from session context and
 * persists picker changes back to the user's built-in accent_theme attribute. A user who never
 * picked an accent gets the admin's Studio default accent (#116 step 5c-2), unsaved.
 */
export const UserAccentThemeBridge = () => {
  const { pathname } = useLocation();
  const { isAuthenticated, currentUser } = useAuth();
  const { clientContext, patchClientContext } = useClientContext();
  const { accentHex, userChoice, applyAccentThemeState, applyAccentThemeVisual } = useAccentTheme();

  const hydratedUserIdRef = useRef<number | null>(null);
  const handledChoiceRef = useRef(userChoice);
  const awaitingStudioDefaultRef = useRef(false);
  const studioThemeQuery = usePortalThemeQuery(STUDIO_PORTAL_SEGMENT, {
    enabled: isAuthenticated && !isLoginPath(pathname),
  });
  const studioDefaultAccentHex = studioThemeQuery.data?.studioDefaultAccentHex ?? null;

  useEffect(() => {
    if (isLoginPath(pathname)) {
      hydratedUserIdRef.current = null;
      resetAccentThemeDefinitionIdCache();
      applyAccentThemeVisual(LOGIN_ACCENT_THEME);
      return;
    }

    if (!isAuthenticated || !currentUser) {
      hydratedUserIdRef.current = null;
      resetAccentThemeDefinitionIdCache();
      return;
    }

    if (hydratedUserIdRef.current === currentUser.id) {
      return;
    }

    const preference = parseAccentThemePreference(clientContext[ACCENT_THEME_CONTEXT_KEY]);
    if (preference) {
      applyAccentThemeState(preference);
    }
    awaitingStudioDefaultRef.current = !preference;

    hydratedUserIdRef.current = currentUser.id;
  }, [applyAccentThemeState, applyAccentThemeVisual, clientContext, currentUser, isAuthenticated, pathname]);

  useEffect(() => {
    if (!awaitingStudioDefaultRef.current || !studioDefaultAccentHex) {
      return;
    }
    awaitingStudioDefaultRef.current = false;
    if (studioDefaultAccentHex.toUpperCase() === accentHex.toUpperCase()) {
      return;
    }
    applyAccentThemeVisual({ hex: studioDefaultAccentHex, source: 'default' });
  }, [accentHex, applyAccentThemeVisual, studioDefaultAccentHex]);

  const currentUserId = currentUser?.id ?? null;
  useEffect(() => {
    // A choice made while signed out belongs to nobody's account.
    if (!isAuthenticated || currentUserId === null) {
      handledChoiceRef.current = userChoice;
      return undefined;
    }
    if (!userChoice || handledChoiceRef.current === userChoice) {
      return undefined;
    }

    const timerId = window.setTimeout(() => {
      handledChoiceRef.current = userChoice;
      void (async () => {
        const saved = await persistUserAccentTheme(userChoice);
        if (saved) {
          patchClientContext({ [ACCENT_THEME_CONTEXT_KEY]: accentThemeToAttributeValue(userChoice) });
        }
      })();
    }, PERSIST_DEBOUNCE_MS);
    return () => window.clearTimeout(timerId);
  }, [currentUserId, isAuthenticated, patchClientContext, userChoice]);

  return null;
};
