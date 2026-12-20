import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAccentTheme } from './AccentThemeContext';
import { useAuth } from './AuthContext';
import { resolveActiveAppearanceSwatchId } from '../features/appearance/lib/appearanceRoute';
import { useThemePresetQuery } from '../shared/api/queries/appearance-presets';
import { applyAccentThemeToDocument } from '../shared/theme/accentColorUtils';
import { isLoginPath } from '../shared/theme/accentThemePreference';
import {
  applyThemeTokenMapToDocument,
  persistThemeTokenMap,
  reconcileNeutralChromeTokens,
} from '../shared/theme/themePresetUtils';
import {
  getAppearanceLivePreviewTokens,
  subscribeAppearanceLivePreview,
} from '../shared/theme/appearanceLivePreview';
import {
  getActivePortalTheme,
  subscribeActivePortalTheme,
} from '../shared/theme/portalThemeRuntime';

/**
 * Paints the theme tokens (#116 step 5c-2): an admin's live portal-theme preview first, then the
 * theme of the portal on screen (its accent wins over the user's), else the locked platform skin
 * of the user's own Studio accent.
 */
export const ThemePresetRuntimeBridge = (): null => {
  const { pathname } = useLocation();
  const { accentHex, source } = useAccentTheme();
  const { isAuthenticated } = useAuth();
  const swatchId = useMemo(
    () => resolveActiveAppearanceSwatchId(accentHex),
    [accentHex],
  );
  const presetQuery = useThemePresetQuery(swatchId, {
    enabled: isAuthenticated && !isLoginPath(pathname),
  });
  const [livePreviewTokens, setLivePreviewTokens] = useState(
    () => getAppearanceLivePreviewTokens(),
  );
  const [portalTheme, setPortalTheme] = useState(() => getActivePortalTheme());
  const paintedPortalRef = useRef(false);

  useEffect(() => subscribeAppearanceLivePreview(() => {
    setLivePreviewTokens(getAppearanceLivePreviewTokens());
  }), []);

  useEffect(() => subscribeActivePortalTheme(() => {
    setPortalTheme(getActivePortalTheme());
  }), []);

  useEffect(() => {
    if (isLoginPath(pathname) || !isAuthenticated) {
      return;
    }

    if (livePreviewTokens) {
      applyThemeTokenMapToDocument(livePreviewTokens);
      return;
    }

    if (portalTheme) {
      applyAccentThemeToDocument(portalTheme.accentHex, false);
      applyThemeTokenMapToDocument(portalTheme.tokens);
      paintedPortalRef.current = true;
      return;
    }

    if (paintedPortalRef.current) {
      // Leaving a portal: the user's own accent comes back.
      applyAccentThemeToDocument(accentHex, source === 'fluent' || source === 'material');
      paintedPortalRef.current = false;
    }

    const preset = presetQuery.data;
    if (preset?.tokens) {
      const tokens = reconcileNeutralChromeTokens(preset.tokens, preset.baseHex, preset.source);
      applyThemeTokenMapToDocument(tokens);
      persistThemeTokenMap(tokens);
    }
  }, [accentHex, isAuthenticated, livePreviewTokens, pathname, portalTheme, presetQuery.data, source]);

  return null;
};
