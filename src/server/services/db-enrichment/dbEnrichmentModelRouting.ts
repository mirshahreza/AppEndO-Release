import type { AiModelEntry, AiSettings } from '../../../shared/api/contracts/ai/types';
import { DEFAULT_AI_COST_CURRENCY, hasAiModelPrice } from '../../../shared/api/contracts/ai/aiCost';
import type { DbEnrichmentSettings } from '../../../shared/api/contracts/db-enrichment';

/**
 * #112 Phase 2 — smart model routing. The allowed chat models are ordered by their Settings price,
 * the cheapest first; an answer that fails a check climbs one step. A model without a price comes
 * after the priced ones (its cost is unknown), in Settings order.
 */

const priceScore = (entry: AiModelEntry): number | null => (
  hasAiModelPrice(entry.pricing)
    ? (entry.pricing?.inputPerMillion ?? 0) + (entry.pricing?.outputPerMillion ?? 0)
    : null
);

/** Enabled chat models the data source may use, cheapest first. */
export const rankEnrichmentModels = (aiSettings: AiSettings | null, allowedModelIds: string[]): AiModelEntry[] => {
  const allowed = allowedModelIds.length > 0 ? new Set(allowedModelIds) : null;
  const candidates = (aiSettings?.models ?? [])
    .filter((model) => model.enabled && model.capabilities?.chat && (!allowed || allowed.has(model.id)));
  return candidates
    .map((entry, index) => ({ entry, index, score: priceScore(entry) }))
    .sort((left, right) => {
      if (left.score !== null && right.score !== null) return left.score - right.score || left.index - right.index;
      if (left.score !== null) return -1;
      if (right.score !== null) return 1;
      return left.index - right.index;
    })
    .map((candidate) => candidate.entry);
};

/**
 * The models a run climbs, first to last. One model when the operator chose one, the strategy is
 * `single`, or nothing else is allowed; otherwise the ranked list, starting at the cheapest.
 */
export const buildModelLadder = (input: {
  aiSettings: AiSettings | null;
  settings: DbEnrichmentSettings;
  /** The model the run would use on its own (chosen or default). */
  modelId: string;
  /** The operator picked a model for this run. */
  requested: boolean;
}): string[] => {
  if (input.requested || input.settings.routing.strategy === 'single') return [input.modelId];
  const ranked = rankEnrichmentModels(input.aiSettings, input.settings.allowedModelIds).map((entry) => entry.id);
  return ranked.length > 0 ? ranked : [input.modelId];
};

export type ModelPrice = { modelId: string; inputPerMillion: number; outputPerMillion: number; currency: string; priced: boolean };

export const modelPrice = (aiSettings: AiSettings | null, modelId: string): ModelPrice => {
  const pricing = aiSettings?.models.find((model) => model.id === modelId)?.pricing;
  return {
    modelId,
    inputPerMillion: pricing?.inputPerMillion ?? 0,
    outputPerMillion: pricing?.outputPerMillion ?? 0,
    currency: pricing?.currency ?? DEFAULT_AI_COST_CURRENCY,
    priced: hasAiModelPrice(pricing),
  };
};

/** Cost of tokens at a model's price, in the price's currency. */
export const costOf = (price: ModelPrice, inputTokens: number, outputTokens: number): number => (
  (inputTokens * price.inputPerMillion + outputTokens * price.outputPerMillion) / 1_000_000
);
