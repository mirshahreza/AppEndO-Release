import React, { useCallback, useEffect, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { CultureProvider } from '../../../app/platform/CultureContext';
import { isPublicAppPath } from '../../../app/platform/publicAppPaths';
import { useAuth } from '../../../contexts/AuthContext';
import { resolveCultureFromPathname } from '../../../core/culture/CultureUrlResolver';
import { LazyEndoPanel } from '../../../components/LazyEndoPanel';
import { usePortalAssistantBrand } from '../../../app/platform/usePortalAssistantBrand';
import { enrichPageContextFromPath, mergeAiPageContext } from '../../api/contracts/ai/pageContext';
import { useAiPageContextEnrichment } from '../../lib/aiPageContextStore';
import { resetEndoSessionSurface } from './resetEndoSessionSurface';
import { usePersistedEndoOpen } from './usePersistedEndoOpen';
import { EndoLaunchDeepLinkEffect } from './EndoLaunchDeepLinkEffect';

/** Single app-wide chat surface — shells only toggle open state, never mount their own panel. */
export const EndoHost: React.FC = () => {
  const { isAuthenticated } = useAuth();
  const location = useLocation();
  const aiPageEnrichment = useAiPageContextEnrichment();
  const [isOpen, setIsOpen] = usePersistedEndoOpen();
  const isPublicSurface = isPublicAppPath(location.pathname);
  const portalAssistant = usePortalAssistantBrand();
  const canRenderEndO = isAuthenticated && !isPublicSurface;
  /** #32 — a portal that hides the assistant only skips rendering; it keeps the user's open state for other portals. */
  const showOnPortal = canRenderEndO && portalAssistant.enabled;
  const { cultureId } = useMemo(
    () => resolveCultureFromPathname(location.pathname),
    [location.pathname],
  );

  useEffect(() => {
    if (!canRenderEndO) {
      resetEndoSessionSurface();
    }
  }, [canRenderEndO]);

  const pageContext = useMemo(
    () => enrichPageContextFromPath(mergeAiPageContext(
      {
        path: location.pathname,
        pageLabel: typeof document !== 'undefined' && document.title.trim()
          ? document.title.trim()
          : 'AppEndO',
        search: location.search || undefined,
      },
      aiPageEnrichment,
    )),
    [aiPageEnrichment, location.pathname, location.search],
  );

  const closePanel = useCallback(() => {
    setIsOpen(false);
  }, [setIsOpen]);

  if (!showOnPortal) {
    return null;
  }

  return (
    <CultureProvider cultureId={cultureId}>
      <EndoLaunchDeepLinkEffect />
      {isOpen ? (
        <LazyEndoPanel
          hostPriority={100}
          isOpen={isOpen}
          onClose={closePanel}
          pageContext={pageContext}
        />
      ) : null}
    </CultureProvider>
  );
};
