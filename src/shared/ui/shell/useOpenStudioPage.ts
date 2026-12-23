import { useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import { useOptionalPlatformMount } from '../../../app/platform/PlatformMountContext';
import { buildMountAbsolutePath } from '../../../app/platform/platformConfigHelpers';
import { STUDIO_MOUNT_ID, toPortalRoutePattern } from '../../api/contracts/platform/mountConstants';
import { resolveStudioMountPathPrefix } from '../../lib/designerComponentPath';
import { useShellNavigate } from './useShellNavigate';

/**
 * Open another Studio page from a page toolbar (navigation guards still run). A culture mount
 * (`/us`) holds every portal, so its Studio pages need the `studio` segment in the path.
 */
export function useOpenStudioPage(): (relativePath: string) => void {
  const navigateShell = useShellNavigate();
  const mount = useOptionalPlatformMount();
  const { pathname } = useLocation();

  return useCallback((relativePath: string) => {
    const path = !mount
      ? buildMountAbsolutePath(resolveStudioMountPathPrefix(pathname), relativePath)
      : buildMountAbsolutePath(
        mount.pathPrefix,
        mount.id === STUDIO_MOUNT_ID ? relativePath : toPortalRoutePattern(relativePath),
      );
    navigateShell(path);
  }, [mount, navigateShell, pathname]);
}
