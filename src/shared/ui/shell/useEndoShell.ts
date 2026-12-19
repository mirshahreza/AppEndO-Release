import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { STUDIO_MOUNT_ID, toPortalRoutePattern } from '../../api/contracts/platform/mountConstants';
import { useOptionalPlatformMount } from '../../../app/platform/PlatformMountContext';
import { buildMountAbsolutePath } from '../../../app/platform/platformConfigHelpers';
import { useAuth } from '../../../contexts/AuthContext';
import { useAvailableAiModelsQuery } from '../../api/queries/aiModels';
import { isAiGloballyEnabled } from '../../lib/aiAccess';
import type { AppToastType } from '../AppToast';

export const ENDO_SETUP_TOAST =
  'Set up at least one AI provider (an API key, or a local runtime such as Ollama) in Settings → AI Models before using EndO.';

const buildAiModelsSettingsRelativePath = (mountId: string) => {
  const sectionPath = 'settings/ai-models';
  if (mountId === STUDIO_MOUNT_ID) {
    return sectionPath;
  }
  return toPortalRoutePattern(sectionPath);
};

export function useEndoShell(
  isOpen: boolean,
  onOpenChange: (open: boolean) => void,
  options?: { enabled?: boolean },
) {
  const navigate = useNavigate();
  const mount = useOptionalPlatformMount();
  const mountId = mount?.id ?? STUDIO_MOUNT_ID;
  const toMountPath = useCallback((relativePath: string) => (
    buildMountAbsolutePath(mount?.pathPrefix ?? '', relativePath)
  ), [mount?.pathPrefix]);
  // #31 — every signed-in user may chat, so the switch and the models come from the user route
  // `/api/ai/models/available`, not from the admin-only AI settings.
  const { currentUser } = useAuth();
  const isAdmin = (currentUser?.roles ?? []).includes('ADMIN');
  const availableQuery = useAvailableAiModelsQuery(options?.enabled ?? true);
  const [toast, setToast] = useState<{ type: AppToastType; text: string } | null>(null);

  const aiEnabled = isAiGloballyEnabled(availableQuery.data?.enabled);
  const hasProvider = (availableQuery.data?.models.length ?? 0) > 0;
  const settingsResolved = availableQuery.isFetched;

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!settingsResolved || aiEnabled || !isOpen) return;
    onOpenChange(false);
  }, [aiEnabled, isOpen, onOpenChange, settingsResolved]);

  const handleOpenChange = useCallback((next: boolean) => {
    if (!next) {
      onOpenChange(false);
      return;
    }

    if (!hasProvider) {
      // Only an admin can set a provider up; anyone else gets the note alone.
      if (isAdmin) navigate(toMountPath(buildAiModelsSettingsRelativePath(mountId)));
      setToast({ type: 'warning', text: ENDO_SETUP_TOAST });
      return;
    }

    onOpenChange(true);
  }, [hasProvider, isAdmin, mountId, navigate, onOpenChange, toMountPath]);

  return {
    aiEnabled,
    handleOpenChange,
    toast,
  };
}
