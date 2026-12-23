import { useAppBootQuery } from '../api/queries/boot';
import {
  isBuilderAreaOpen,
  normalizePlatformStudioToolsConfig,
  type StudioBuilderAreaId,
} from '../api/contracts/studioTools/config';

/** Whether a builder area is on in Settings → Studio tools. Reads the loaded boot payload; never fetches. */
export function useBuilderAreaOpen(area: StudioBuilderAreaId): boolean {
  const config = useAppBootQuery(false).data?.studioTools;
  return isBuilderAreaOpen(normalizePlatformStudioToolsConfig(config), area);
}
