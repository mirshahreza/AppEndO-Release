import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { isAdminUser } from '../../../app/guards/roleAccess';
import { useOptionalPortal } from '../../../app/platform/PortalContext';
import { usePlatformMount } from '../../../app/platform/PlatformMountContext';
import { useAuth } from '../../../contexts/AuthContext';
import {
  COMPONENT_ALONE_PORTAL_SEGMENT,
  STUDIO_PORTAL_SEGMENT,
} from '../../../shared/api/contracts/platform/mountConstants';
import { useExperienceManifestQuery } from '../../../shared/api/queries/platform';
import {
  PortalThemeSaveError,
  usePortalThemeQuery,
  useResetPortalThemeMutation,
  useSavePortalThemeMutation,
  useSaveStudioDefaultAccentMutation,
} from '../../../shared/api/queries/portalTheme';
import {
  checkPortalThemeContrast,
  DEFAULT_PORTAL_THEME,
  resolvePortalThemeTokens,
  sanitizePortalThemeTokens,
} from '../../../shared/theme/portalTheme';
import { setColorModePreview, type ResolvedColorMode } from '../../../shared/theme/colorMode';
import {
  syncDerivedThemeTokens,
  type ThemeTokenMap,
} from '../../../shared/theme/themePresetUtils';
import {
  applyAppearanceLivePreview,
  setAppearanceLivePreviewTokens,
} from '../../../shared/theme/appearanceLivePreview';
import {
  buildAppearanceListRelativePath,
  parseAppearanceEditId,
  resolveAppearanceRouteSuffix,
} from '../lib/appearanceRoute';

const HISTORY_LIMIT = 50;

/** One portal theme being edited: its accent, every token it paints and its pinned color mode. */
type PortalThemeDraft = {
  accentHex: string;
  tokens: ThemeTokenMap;
  /** null: every user keeps their own mode. */
  colorMode: ResolvedColorMode | null;
};

const draftFromAccent = (accentHex: string, colorMode: ResolvedColorMode | null): PortalThemeDraft => ({
  accentHex,
  colorMode,
  tokens: resolvePortalThemeTokens({ accentHex, tokens: {} }),
});

/** Only the tokens that differ from what the accent derives are saved as overrides. */
const overridesOf = (draft: PortalThemeDraft): ThemeTokenMap => {
  const derived = resolvePortalThemeTokens({ accentHex: draft.accentHex, tokens: {} });
  const own = sanitizePortalThemeTokens(draft.tokens);
  return Object.fromEntries(Object.entries(own).filter(([key, value]) => derived[key] !== value));
};

/**
 * Appearance page model (#116 step 5c-2). Every user keeps their personal Studio prefs (the
 * shell section); admins also edit each portal's theme and the Studio default accent.
 */
export function useAppearancePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { mountId, toMountPath } = usePlatformMount();
  const application = useOptionalPortal();
  const { currentUser } = useAuth();
  const isAdmin = isAdminUser(currentUser);
  const manifestQuery = useExperienceManifestQuery('admin', isAdmin);
  const routeParamSuffix = useParams()['*'];
  const applicationSuffix = application?.pageRemainderPath.replace(/^\/+/, '') || undefined;
  const pathSuffix = resolveAppearanceRouteSuffix(applicationSuffix ?? routeParamSuffix);

  // Portals as on the Portals page; Studio, the preview-only portal and redirects have no theme.
  const portals = useMemo(
    () => (manifestQuery.data?.portals ?? [])
      .filter((portal) => portal.segment !== STUDIO_PORTAL_SEGMENT
        && portal.segment !== COMPONENT_ALONE_PORTAL_SEGMENT
        && portal.entryMode !== 'redirect')
      .map((portal) => ({ id: portal.segment, name: portal.name || portal.segment })),
    [manifestQuery.data?.portals],
  );
  const [selectedPortalId, setSelectedPortalId] = useState<string | null>(null);
  const portalId = selectedPortalId && portals.some((portal) => portal.id === selectedPortalId)
    ? selectedPortalId
    : portals[0]?.id ?? null;
  const [isEditingPortalTheme, setEditingPortalTheme] = useState(false);

  const themeQuery = usePortalThemeQuery(portalId, { enabled: isAdmin });
  const studioQuery = usePortalThemeQuery(STUDIO_PORTAL_SEGMENT, { enabled: isAdmin });
  const saveMutation = useSavePortalThemeMutation(portalId ?? '');
  const resetMutation = useResetPortalThemeMutation(portalId ?? '');
  const studioAccentMutation = useSaveStudioDefaultAccentMutation();

  const [draft, setDraft] = useState<PortalThemeDraft | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [historyVersion, setHistoryVersion] = useState(0);
  const draftRef = useRef<PortalThemeDraft | null>(null);
  const hydratedPortalIdRef = useRef<string | null>(null);
  const pastRef = useRef<PortalThemeDraft[]>([]);
  const futureRef = useRef<PortalThemeDraft[]>([]);
  draftRef.current = draft;

  useEffect(() => {
    if (!parseAppearanceEditId(pathSuffix)) {
      return;
    }
    navigate(toMountPath(buildAppearanceListRelativePath(mountId)), { replace: true });
  }, [mountId, navigate, pathSuffix, toMountPath]);

  const resetHistory = useCallback(() => {
    pastRef.current = [];
    futureRef.current = [];
    setHistoryVersion((version) => version + 1);
  }, []);

  const showDraft = useCallback((next: PortalThemeDraft, dirty: boolean) => {
    setDraft(next);
    setIsDirty(dirty);
    setFormError(null);
  }, []);

  // Load the selected portal's saved theme (or the platform default) into the editor.
  useEffect(() => {
    const view = themeQuery.data;
    if (!portalId || !view || view.portal !== portalId) {
      return;
    }
    if (hydratedPortalIdRef.current === portalId && draftRef.current) {
      return;
    }
    hydratedPortalIdRef.current = portalId;
    const theme = view.theme ?? DEFAULT_PORTAL_THEME;
    showDraft({
      accentHex: theme.accentHex,
      tokens: view.resolvedTokens ?? resolvePortalThemeTokens(theme),
      colorMode: view.theme?.colorMode ?? null,
    }, false);
    resetHistory();
  }, [portalId, resetHistory, showDraft, themeQuery.data]);

  // The Studio chrome previews the draft while the portal theme section is open.
  useEffect(() => {
    if (isEditingPortalTheme && draft) {
      applyAppearanceLivePreview(draft.tokens);
    } else {
      setAppearanceLivePreviewTokens(null);
    }
  }, [draft, isEditingPortalTheme]);

  // Start the preview in the portal's pinned mode; the preview switch can then show the other modes.
  const draftColorMode = draft?.colorMode ?? null;
  useEffect(() => {
    setColorModePreview(isEditingPortalTheme ? draftColorMode : null);
  }, [draftColorMode, isEditingPortalTheme, portalId]);

  useEffect(() => () => {
    setAppearanceLivePreviewTokens(null);
    setColorModePreview(null);
  }, []);

  const commit = useCallback((produce: (current: PortalThemeDraft) => PortalThemeDraft) => {
    const current = draftRef.current;
    if (!current) {
      return;
    }
    pastRef.current = [...pastRef.current.slice(-(HISTORY_LIMIT - 1)), current];
    futureRef.current = [];
    setHistoryVersion((version) => version + 1);
    showDraft(produce(current), true);
  }, [showDraft]);

  const updateToken = useCallback((key: string, value: string) => {
    commit((current) => ({
      ...current,
      tokens: syncDerivedThemeTokens({ ...current.tokens, [key]: value }, { preferredMirrorKey: key }),
    }));
  }, [commit]);

  /** A new accent derives every color again; earlier single-color edits are dropped (undo brings them back). */
  const setPortalAccent = useCallback((accentHex: string) => {
    commit((current) => draftFromAccent(accentHex.toUpperCase(), current.colorMode));
  }, [commit]);

  const setPortalColorMode = useCallback((colorMode: ResolvedColorMode | null) => {
    commit((current) => ({ ...current, colorMode }));
  }, [commit]);

  const regenerateFromBase = useCallback(() => {
    commit((current) => draftFromAccent(current.accentHex, current.colorMode));
  }, [commit]);

  const stepHistory = useCallback((from: PortalThemeDraft[], to: PortalThemeDraft[]) => {
    const target = from.pop();
    const current = draftRef.current;
    if (!target || !current) {
      return;
    }
    to.push(current);
    setHistoryVersion((version) => version + 1);
    showDraft(target, true);
  }, [showDraft]);

  const undo = useCallback(() => stepHistory(pastRef.current, futureRef.current), [stepHistory]);
  const redo = useCallback(() => stepHistory(futureRef.current, pastRef.current), [stepHistory]);

  const save = useCallback(async () => {
    const current = draftRef.current;
    if (!current || !portalId) {
      return;
    }
    try {
      const view = await saveMutation.mutateAsync({
        accentHex: current.accentHex,
        tokens: overridesOf(current),
        colorMode: current.colorMode ?? 'personal',
      });
      showDraft({
        accentHex: view.theme?.accentHex ?? current.accentHex,
        tokens: view.resolvedTokens ?? current.tokens,
        colorMode: view.theme?.colorMode ?? null,
      }, false);
    } catch (error) {
      setFormError(error instanceof PortalThemeSaveError || error instanceof Error ? error.message : 'Failed to save portal theme.');
    }
  }, [portalId, saveMutation, showDraft]);

  const resetToDefault = useCallback(async () => {
    if (!portalId) {
      return;
    }
    try {
      await resetMutation.mutateAsync();
      showDraft(draftFromAccent(DEFAULT_PORTAL_THEME.accentHex, null), false);
      resetHistory();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Failed to reset portal theme.');
    }
  }, [portalId, resetHistory, resetMutation, showDraft]);

  const selectPortal = useCallback((id: string) => {
    if (id === portalId) {
      return;
    }
    hydratedPortalIdRef.current = null;
    setDraft(null);
    setIsDirty(false);
    setFormError(null);
    setSelectedPortalId(id);
  }, [portalId]);

  const saveStudioDefaultAccent = useCallback(async (accentHex: string) => {
    try {
      await studioAccentMutation.mutateAsync(accentHex);
      setFormError(null);
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Failed to save the Studio default accent.');
    }
  }, [studioAccentMutation]);

  const contrast = useMemo(() => (draft ? checkPortalThemeContrast(draft.tokens) : []), [draft]);
  const canUndo = useMemo(() => pastRef.current.length > 0, [historyVersion]);
  const canRedo = useMemo(() => futureRef.current.length > 0, [historyVersion]);

  return {
    isAdmin,
    portals,
    portalId,
    selectPortal,
    setEditingPortalTheme,
    draft,
    isDirty,
    hasSavedTheme: Boolean(themeQuery.data?.theme),
    contrast,
    canSave: isDirty && contrast.every((pair) => pair.ok),
    formError,
    updateToken,
    setPortalAccent,
    setPortalColorMode,
    regenerateFromBase,
    undo,
    redo,
    canUndo,
    canRedo,
    save,
    resetToDefault,
    isSaving: saveMutation.isPending || resetMutation.isPending,
    isThemeLoading: Boolean(portalId) && (themeQuery.isLoading || !draft),
    isThemeError: themeQuery.isError,
    themeErrorMessage: themeQuery.error?.message,
    retryLoad: () => void themeQuery.refetch(),
    isRefreshing: themeQuery.isFetching,
    studioDefaultAccentHex: studioQuery.data?.studioDefaultAccentHex ?? null,
    saveStudioDefaultAccent,
    isSavingStudioDefaultAccent: studioAccentMutation.isPending,
    pathname: location.pathname,
  };
}

export type AppearancePageModel = ReturnType<typeof useAppearancePage>;
