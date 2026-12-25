import { useAppBootQuery } from '../api/queries/boot';
import {
  isBuilderAreaOpen,
  limitStudioToolsToNode,
  normalizePlatformStudioToolsConfig,
  type StudioBuilderAreaId,
} from '../api/contracts/studioTools/config';

/** Whether a builder area is on in Settings → Studio tools and part of this node. Reads the loaded boot payload; never fetches. */
export function useBuilderAreaOpen(area: StudioBuilderAreaId): boolean {
  const boot = useAppBootQuery(false).data;
  const config = normalizePlatformStudioToolsConfig(boot?.studioTools);
  return isBuilderAreaOpen(limitStudioToolsToNode(config, boot?.nodeFeatures), area);
}
