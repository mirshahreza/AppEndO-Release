import {
  AI_AUTONOMY_TIERS,
  type AiAutonomyAccess,
  type AiAutonomyTier,
} from '../../../shared/api/contracts/ai/autonomyTiers';

/**
 * V5 Phase P11 § V5-17, #31 Phase 1 — the autonomy dial: HOW MUCH the agent may apply without
 * explicit human confirmation. Independent of `GovernanceDepth` (how much of the internal
 * pipeline runs).
 *
 * Every run starts at `CO_PILOT` (owner decision, #31): changes wait for approval. The user may
 * pick `AUTOPILOT` or `ADVISOR_ONLY` in the chat, up to the highest tier their roles allow.
 */
export type AutonomyTier = AiAutonomyTier;

export const DEFAULT_AUTONOMY_TIER: AutonomyTier = 'CO_PILOT';

/**
 * Highest tier a role may choose. A role with no entry may choose any tier. A platform operator
 * who wants to restrict a role (for example to `ADVISOR_ONLY`) adds it here.
 */
export type RoleAutonomyCeilings = Readonly<Record<string, AutonomyTier>>;

const ROLE_MAX_AUTONOMY_TIER: RoleAutonomyCeilings = {};

const rank = (tier: AutonomyTier): number => AI_AUTONOMY_TIERS.indexOf(tier);

/** Most restrictive wins when a user has several roles with a configured ceiling. */
export const resolveMaxAutonomyTierForRoles = (
  roleNames: readonly string[],
  ceilings: RoleAutonomyCeilings = ROLE_MAX_AUTONOMY_TIER,
): AutonomyTier => (
  roleNames
    .map((role) => ceilings[role])
    .filter((tier): tier is AutonomyTier => tier !== undefined)
    .reduce<AutonomyTier>((lowest, tier) => (rank(tier) < rank(lowest) ? tier : lowest), 'AUTOPILOT')
);

/** `tier`, lowered to `max` when it is higher. */
export const clampAutonomyTier = (tier: AutonomyTier, max: AutonomyTier): AutonomyTier => (
  rank(tier) > rank(max) ? max : tier
);
const clampTier = clampAutonomyTier;

/** The tier a run uses: the one asked for in the chat (else the default), capped by the roles. */
export const resolveAutonomyTierForRoles = (
  roleNames: readonly string[],
  requested?: AutonomyTier,
  ceilings: RoleAutonomyCeilings = ROLE_MAX_AUTONOMY_TIER,
): AutonomyTier => clampTier(requested ?? DEFAULT_AUTONOMY_TIER, resolveMaxAutonomyTierForRoles(roleNames, ceilings));

/**
 * #31 decision 20 — the tier a chat run uses: what the roles allow (above), then capped by the
 * eval ceiling of the run's kind of work, so the cap is min(role limit, eval ceiling).
 */
export const resolveAutonomyTierForRun = (
  roleNames: readonly string[],
  requested: AutonomyTier | undefined,
  evalCeiling: AutonomyTier,
  ceilings: RoleAutonomyCeilings = ROLE_MAX_AUTONOMY_TIER,
): AutonomyTier => clampAutonomyTier(resolveAutonomyTierForRoles(roleNames, requested, ceilings), evalCeiling);

/** What the chat offers: the default (capped) and every tier up to the roles' ceiling. */
export const resolveAutonomyAccessForRoles = (
  roleNames: readonly string[],
  ceilings: RoleAutonomyCeilings = ROLE_MAX_AUTONOMY_TIER,
): AiAutonomyAccess => {
  const max = resolveMaxAutonomyTierForRoles(roleNames, ceilings);
  return {
    defaultTier: clampTier(DEFAULT_AUTONOMY_TIER, max),
    allowedTiers: AI_AUTONOMY_TIERS.filter((tier) => rank(tier) <= rank(max)),
  };
};

/**
 * Only AUTOPILOT applies unattended. CO_PILOT and ADVISOR_ONLY both keep the human-approval step,
 * even when the Policy Engine would allow the action.
 */
export const isAutoApplyAllowedForTier = (tier: AutonomyTier): boolean => tier === 'AUTOPILOT';
