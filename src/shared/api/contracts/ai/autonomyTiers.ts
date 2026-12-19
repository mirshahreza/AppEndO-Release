/**
 * #31 Phase 1 — how much the assistant may apply without asking, chosen per chat run within what
 * the user's roles allow. Least to most autonomous; the server clamps a requested tier to the
 * highest one the roles allow.
 */
export const AI_AUTONOMY_TIERS = ['ADVISOR_ONLY', 'CO_PILOT', 'AUTOPILOT'] as const;

export type AiAutonomyTier = typeof AI_AUTONOMY_TIERS[number];

export const isAiAutonomyTier = (value: unknown): value is AiAutonomyTier => (
  typeof value === 'string' && (AI_AUTONOMY_TIERS as readonly string[]).includes(value)
);

/** What the chat may offer this user: the default tier and every tier the roles allow. */
export type AiAutonomyAccess = {
  defaultTier: AiAutonomyTier;
  allowedTiers: AiAutonomyTier[];
};
