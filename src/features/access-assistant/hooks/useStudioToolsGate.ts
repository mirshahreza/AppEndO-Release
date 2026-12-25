import { useMemo } from 'react';
import { useAuth } from '../../../contexts/AuthContext';
import { isAdminUser, hasRequiredRole } from '../../../app/guards/roleAccess';
import { useAppBootQuery } from '../../../shared/api/queries/boot';
import {
  limitStudioToolsToNode,
  normalizePlatformStudioToolsConfig,
  resolveVisibleStudioTools,
  type StudioToolsItemId,
} from '../../../shared/api/contracts/studioTools/config';

/** Studio tools this user gets: the role check plus the switches in Settings → Studio tools. */
export function useVisibleStudioTools(): StudioToolsItemId[] {
  const { currentUser } = useAuth();
  const roleAllowed = isAdminUser(currentUser) || hasRequiredRole(currentUser, ['DEVELOPER']);
  // Reads the boot payload the app already loaded; never fetches on its own.
  const boot = useAppBootQuery(false).data;
  const config = boot?.studioTools;
  const nodeFeatures = boot?.nodeFeatures;
  return useMemo(
    () => (roleAllowed
      ? resolveVisibleStudioTools(limitStudioToolsToNode(normalizePlatformStudioToolsConfig(config), nodeFeatures))
      : []),
    [config, nodeFeatures, roleAllowed],
  );
}

/** Whether the Studio tools menu shows at all, or — with an item id — whether that tool is available. */
export function useStudioToolsGate(item?: StudioToolsItemId): boolean {
  const visible = useVisibleStudioTools();
  return item ? visible.includes(item) : visible.length > 0;
}
