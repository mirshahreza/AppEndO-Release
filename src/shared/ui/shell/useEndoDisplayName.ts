import { useAvailableAiModelsQuery } from '../../api/queries/aiModels';
import { resolveEndoDisplayName } from '../../lib/endoDisplayName';
import { usePortalAssistantBrand } from '../../../app/platform/usePortalAssistantBrand';

/** #467 / #32 — the agent's user-facing name: portal assistant name, then Platform Settings → AI, then EndO. */
export function useEndoDisplayName(): string {
  // #31 — from the user route `/api/ai/models/available`: AI settings are admin-only.
  const availableQuery = useAvailableAiModelsQuery();
  const portalAssistant = usePortalAssistantBrand();
  return resolveEndoDisplayName(availableQuery.data?.agentDisplayName, portalAssistant.displayName);
}
