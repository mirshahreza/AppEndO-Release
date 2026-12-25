import { useEffect, useRef } from 'react';
import type { AppearanceSessionResponse } from '../shared/api/contracts/appearance/shellExperience.schema';
import { useLocation } from 'react-router-dom';
import { useAuth } from './AuthContext';
import { useShellExperience } from './ShellExperienceContext';
import { useAppearanceSession, saveUserShellExperience } from '../shared/api/queries/appearance';
import {
  persistExpandedNavGroups,
  persistSidebarCollapsed,
  readStoredExpandedNavGroups,
  readStoredSidebarCollapsed,
} from '../shared/ui/adminLayoutPreferences';
import { isLoginPath } from '../shared/theme/accentThemePreference';
import { setColorModePreference } from '../shared/theme/colorMode';
import {
  ADMIN_SHELL_SIDEBAR_WIDTH_EXPANDED_DEFAULT_PX,
  applyAdminShellSidebarWidthCssVariables,
} from '../shared/ui/adminShellSidebarWidth';

const PERSIST_DEBOUNCE_MS = 450;

const sidebarPreferenceKey = (collapsed: boolean, expandedGroups: Iterable<string>): string =>
  JSON.stringify([collapsed, [...expandedGroups].sort()]);

/**
 * Loads appearance session after login and persists sidebar / nav-group overrides.
 */
export const UserShellExperienceBridge = () => {
  const { pathname } = useLocation();
  const { isAuthenticated, currentUser } = useAuth();
  const {
    mountId,
    applySession,
    sidebarCollapsed,
    navExpandedGroups,
    allowUserSidebarPreference,
    sidebarExpandedWidthPx,
  } = useShellExperience();

  const sessionQuery = useAppearanceSession(
    mountId,
    isAuthenticated && !isLoginPath(pathname),
  );

  /** What the server holds; null until the session is loaded, so defaults never overwrite it. */
  const savedPreferenceKeyRef = useRef<string | null>(null);
  const persistTimerRef = useRef<number | null>(null);
  const hydratedUserIdRef = useRef<number | null>(null);
  const appliedSessionRef = useRef<AppearanceSessionResponse | null>(null);

  useEffect(() => {
    if (isLoginPath(pathname)) {
      hydratedUserIdRef.current = null;
      appliedSessionRef.current = null;
      savedPreferenceKeyRef.current = null;
    }
  }, [pathname]);

  useEffect(() => {
    if (isLoginPath(pathname) || !isAuthenticated || !currentUser) {
      return;
    }

    const session = sessionQuery.data as AppearanceSessionResponse | undefined;
    if (session) {
      if (appliedSessionRef.current === session) {
        return;
      }
      appliedSessionRef.current = session;
      savedPreferenceKeyRef.current = sidebarPreferenceKey(
        session.effective.sidebarCollapsed,
        session.effective.navExpandedGroups,
      );
      applySession(session);
      const savedColorMode = session.userExperience?.colorMode;
      if (savedColorMode) {
        setColorModePreference(savedColorMode);
      }
      persistSidebarCollapsed(session.effective.sidebarCollapsed);
      persistExpandedNavGroups(new Set(session.effective.navExpandedGroups));
      hydratedUserIdRef.current = currentUser.id;
      return;
    }

    if (sessionQuery.isError && hydratedUserIdRef.current !== currentUser.id) {
      const fallbackCollapsed = readStoredSidebarCollapsed() ?? false;
      const fallbackGroups = readStoredExpandedNavGroups() ?? new Set<string>();
      savedPreferenceKeyRef.current = sidebarPreferenceKey(fallbackCollapsed, fallbackGroups);
      appliedSessionRef.current = null;
      applySession({
        success: true,
        mountId,
        portalDefaults: {
          version: 1,
          sidebarDefaultCollapsed: false,
          sidebarCollapsePolicy: 'rail',
          allowUserSidebarPreference: true,
          sidebarExpandedWidthPx: ADMIN_SHELL_SIDEBAR_WIDTH_EXPANDED_DEFAULT_PX,
          layoutWidth: 'fluid',
          layoutWidthUserControl: true,
        },
        userExperience: null,
        effective: {
          sidebarCollapsed: fallbackCollapsed,
          sidebarCollapsePolicy: 'rail',
          allowUserSidebarPreference: true,
          sidebarExpandedWidthPx: ADMIN_SHELL_SIDEBAR_WIDTH_EXPANDED_DEFAULT_PX,
          layoutWidth: 'fluid',
          layoutWidthUserControl: true,
          navExpandedGroups: [...fallbackGroups],
        },
        isAdmin: false,
      });
      hydratedUserIdRef.current = currentUser.id;
    }
  }, [
    applySession,
    currentUser,
    isAuthenticated,
    mountId,
    pathname,
    sessionQuery.data,
    sessionQuery.isError,
  ]);

  useEffect(() => {
    applyAdminShellSidebarWidthCssVariables(sidebarExpandedWidthPx);
  }, [sidebarExpandedWidthPx]);

  useEffect(() => {
    if (!isAuthenticated || !currentUser || !allowUserSidebarPreference) {
      return undefined;
    }

    if (savedPreferenceKeyRef.current === null) {
      return undefined;
    }

    persistSidebarCollapsed(sidebarCollapsed);
    persistExpandedNavGroups(navExpandedGroups);

    const preferenceKey = sidebarPreferenceKey(sidebarCollapsed, navExpandedGroups);
    if (savedPreferenceKeyRef.current === preferenceKey) {
      return undefined;
    }

    persistTimerRef.current = window.setTimeout(() => {
      persistTimerRef.current = null;
      savedPreferenceKeyRef.current = preferenceKey;
      void saveUserShellExperience({
        version: 1,
        sidebarCollapsed,
        navExpandedGroups: [...navExpandedGroups],
      }).catch(() => {
        // Not saved: the next change is sent even when it returns to the value before this one.
        if (savedPreferenceKeyRef.current === preferenceKey) {
          savedPreferenceKeyRef.current = '';
        }
      });
    }, PERSIST_DEBOUNCE_MS);

    return () => {
      if (persistTimerRef.current !== null) {
        window.clearTimeout(persistTimerRef.current);
        persistTimerRef.current = null;
      }
    };
  }, [
    allowUserSidebarPreference,
    currentUser,
    isAuthenticated,
    navExpandedGroups,
    sidebarCollapsed,
  ]);

  return null;
};
