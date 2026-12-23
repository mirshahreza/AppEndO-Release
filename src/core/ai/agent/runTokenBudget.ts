/** Default per-run token budget when Settings → Engine → Agent leaves it unset. */
export const DEFAULT_MAX_TOKENS_PER_RUN = 200_000;

/**
 * The run budget never exceeds the model's context window. Compaction starts at a share of
 * this budget (72%), so a budget larger than the window (e.g. 200k on a 128k model) meant the
 * provider rejected the request before history was ever condensed.
 */
export const resolveRunTokenBudget = (
  configuredBudget: number | undefined,
  contextWindowTokens: number | undefined,
): number => {
  const budget = typeof configuredBudget === 'number' && configuredBudget > 0
    ? configuredBudget
    : DEFAULT_MAX_TOKENS_PER_RUN;
  const window = typeof contextWindowTokens === 'number' && contextWindowTokens > 0
    ? contextWindowTokens
    : Number.POSITIVE_INFINITY;
  return Math.min(budget, window);
};

/** Ask-mode loop limit when the settings leave it unset. */
export const DEFAULT_MAX_ITERATIONS_ASK = 8;
