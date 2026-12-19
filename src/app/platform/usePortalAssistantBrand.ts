import type { ResolvedPortalAssistantBrand } from '../../shared/api/contracts/platform/portalBrand';
import { useResolvedPortalBrand } from './usePortalBrand';

const PLATFORM_DEFAULT_ASSISTANT: ResolvedPortalAssistantBrand = { enabled: true };

/** #32 — assistant identity of the portal on the current route; enabled with no overrides when unset. */
export function usePortalAssistantBrand(): ResolvedPortalAssistantBrand {
  return useResolvedPortalBrand().assistant ?? PLATFORM_DEFAULT_ASSISTANT;
}
