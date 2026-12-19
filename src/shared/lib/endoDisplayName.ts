/** #467 — what the UI calls the agent when the platform setting is empty. Internally it is always EndO. */
export const ENDO_DEFAULT_DISPLAY_NAME = 'EndO';

/**
 * User-facing agent name: the portal's assistant name (#32), then the AI setting
 * `agentDisplayName`, then EndO.
 */
export function resolveEndoDisplayName(
  agentDisplayName: string | undefined | null,
  portalDisplayName?: string | null,
): string {
  return portalDisplayName?.trim() || agentDisplayName?.trim() || ENDO_DEFAULT_DISPLAY_NAME;
}
