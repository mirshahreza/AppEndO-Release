import { useAiSettingsQuery } from '../../api/queries/aiModels';
import { resolveEndoDisplayName } from '../../lib/endoDisplayName';
import { usePortalAssistantBrand } from '../../../app/platform/usePortalAssistantBrand';

/** #467 / #32 — the agent's user-facing name: portal assistant name, then Platform Settings → AI, then EndO. */
export function useEndoDisplayName(): string {
  const settingsQuery = useAiSettingsQuery();
  const portalAssistant = usePortalAssistantBrand();
  return resolveEndoDisplayName(settingsQuery.data?.agentDisplayName, portalAssistant.displayName);
}
