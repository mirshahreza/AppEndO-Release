import { AiValidationError } from './errors';

/**
 * #31 Phase 5 (A5) — per-model profile: how much a model can take and how its draft answers are
 * asked for. Stored on each model in Settings → AI Models (`AiModelEntry.profile`) next to its
 * capabilities; the context size is the model's existing `contextWindowTokens`.
 *
 * Every field is optional in Settings: an empty field takes the default of the model's host
 * (cloud or local, see `resolveAiModelProfile`).
 *
 * Tool calling on vLLM and Ollama also depends on the server's per-model tool parser (e.g. vLLM
 * `--tool-call-parser`, the Ollama model template). A model whose server has no parser for it
 * answers tool calls as plain text, whatever this profile says.
 */

export const AI_STRUCTURED_OUTPUT_MODES = ['native', 'json-prompt', 'none'] as const;
export type AiStructuredOutputMode = (typeof AI_STRUCTURED_OUTPUT_MODES)[number];

export const AI_MODEL_TIERS = ['simple', 'capable'] as const;
export type AiModelTier = (typeof AI_MODEL_TIERS)[number];

/** What the operator set on one model. Empty fields take the host default. */
export type AiModelProfile = {
  /** Most tools sent to the model in one agent turn. */
  maxToolsPerTurn?: number;
  /** Repair calls after a draft answer fails its schema (0–3). */
  repairRounds?: number;
  /** How draft tasks ask for JSON: provider structured output, schema in the prompt, or plain chat. */
  structuredOutput?: AiStructuredOutputMode;
  /** `simple` models suit short declarative drafts; `capable` models take any task. */
  tier?: AiModelTier;
};

/** The profile in effect for one model: the operator's values over the host defaults. */
export type ResolvedAiModelProfile = Required<AiModelProfile> & {
  contextWindowTokens: number;
  local: boolean;
};

export const AI_MODEL_PROFILE_RANGES = {
  contextWindowTokens: { min: 2_048, max: 10_000_000 },
  maxToolsPerTurn: { min: 1, max: 256 },
  repairRounds: { min: 0, max: 3 },
} as const;

/** Cloud models: large context, every tool, provider structured output. */
export const CLOUD_MODEL_PROFILE_DEFAULTS: Required<AiModelProfile> & { contextWindowTokens: number } = {
  contextWindowTokens: 128_000,
  maxToolsPerTurn: 128,
  repairRounds: 1,
  structuredOutput: 'native',
  tier: 'capable',
};

/**
 * Local models (Ollama, LM Studio, vLLM, LocalAI, other local servers): conservative — a small
 * context, a short tool list, the schema written into the prompt and two repair rounds.
 */
export const LOCAL_MODEL_PROFILE_DEFAULTS: Required<AiModelProfile> & { contextWindowTokens: number } = {
  contextWindowTokens: 32_768,
  maxToolsPerTurn: 12,
  repairRounds: 2,
  structuredOutput: 'json-prompt',
  tier: 'simple',
};

export const defaultAiModelProfile = (local: boolean) => (
  local ? LOCAL_MODEL_PROFILE_DEFAULTS : CLOUD_MODEL_PROFILE_DEFAULTS
);

const isRecord = (value: unknown): value is Record<string, unknown> => (
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)
);

const readInteger = (
  value: unknown,
  range: { min: number; max: number },
  label: string,
): number | undefined => {
  if (value === undefined || value === null || value === '') return undefined;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < range.min || parsed > range.max) {
    throw new AiValidationError(`${label} must be a whole number between ${range.min} and ${range.max}.`);
  }
  return parsed;
};

/** Validates the profile of one model. Returns undefined when nothing is set. */
export const normalizeAiModelProfile = (input: unknown, modelId: string): AiModelProfile | undefined => {
  if (input === undefined || input === null) return undefined;
  if (!isRecord(input)) {
    throw new AiValidationError(`Model "${modelId}" profile must be an object.`);
  }
  const profile: AiModelProfile = {};
  const maxToolsPerTurn = readInteger(
    input.maxToolsPerTurn,
    AI_MODEL_PROFILE_RANGES.maxToolsPerTurn,
    `Model "${modelId}" profile.maxToolsPerTurn`,
  );
  if (maxToolsPerTurn !== undefined) profile.maxToolsPerTurn = maxToolsPerTurn;
  const repairRounds = readInteger(
    input.repairRounds,
    AI_MODEL_PROFILE_RANGES.repairRounds,
    `Model "${modelId}" profile.repairRounds`,
  );
  if (repairRounds !== undefined) profile.repairRounds = repairRounds;
  if (input.structuredOutput !== undefined && input.structuredOutput !== null && input.structuredOutput !== '') {
    if (!(AI_STRUCTURED_OUTPUT_MODES as readonly unknown[]).includes(input.structuredOutput)) {
      throw new AiValidationError(`Model "${modelId}" profile.structuredOutput must be native, json-prompt or none.`);
    }
    profile.structuredOutput = input.structuredOutput as AiStructuredOutputMode;
  }
  if (input.tier !== undefined && input.tier !== null && input.tier !== '') {
    if (!(AI_MODEL_TIERS as readonly unknown[]).includes(input.tier)) {
      throw new AiValidationError(`Model "${modelId}" profile.tier must be simple or capable.`);
    }
    profile.tier = input.tier as AiModelTier;
  }
  return Object.keys(profile).length > 0 ? profile : undefined;
};

/**
 * The profile in effect: the operator's values, else the host default. `catalogContextWindowTokens`
 * is the catalog size of a known cloud model (used when the operator left the size empty).
 */
export const resolveAiModelProfile = (
  entry: { contextWindowTokens?: number; profile?: AiModelProfile },
  options: { local: boolean; catalogContextWindowTokens?: number },
): ResolvedAiModelProfile => {
  const defaults = defaultAiModelProfile(options.local);
  const configuredWindow = entry.contextWindowTokens && entry.contextWindowTokens > 0
    ? entry.contextWindowTokens
    : undefined;
  const catalogWindow = !options.local && options.catalogContextWindowTokens && options.catalogContextWindowTokens > 0
    ? options.catalogContextWindowTokens
    : undefined;
  return {
    contextWindowTokens: configuredWindow ?? catalogWindow ?? defaults.contextWindowTokens,
    maxToolsPerTurn: entry.profile?.maxToolsPerTurn ?? defaults.maxToolsPerTurn,
    repairRounds: entry.profile?.repairRounds ?? defaults.repairRounds,
    structuredOutput: entry.profile?.structuredOutput ?? defaults.structuredOutput,
    tier: entry.profile?.tier ?? defaults.tier,
    local: options.local,
  };
};
