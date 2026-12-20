import type {
  DbEnrichmentConfidenceBasis,
  DbEnrichmentDomainStatus,
  DbEnrichmentItemStatus,
  DbEnrichmentPauseReason,
  DbEnrichmentObjectType,
  DbEnrichmentReadiness,
  DbEnrichmentResource,
  DbEnrichmentResourceReason,
  DbEnrichmentResourceState,
  DbEnrichmentRunMode,
  DbEnrichmentRunStage,
  DbEnrichmentRunStatus,
} from '../../../shared/api/contracts/db-enrichment';

/** #112 — translation keys and small-area color classes for the DB Enrichment enums. */

export const READINESS_LABEL_KEY: Record<DbEnrichmentReadiness, string> = {
  empty: 'dbEnrichment.readiness.empty',
  draft: 'dbEnrichment.readiness.draft',
  usable: 'dbEnrichment.readiness.usable',
  complete: 'dbEnrichment.readiness.complete',
};

export const READINESS_BADGE_CLASS: Record<DbEnrichmentReadiness, string> = {
  empty: 'border-slate-200 bg-slate-50 text-slate-600',
  draft: 'border-amber-200 bg-amber-50 text-amber-800',
  usable: 'border-sky-200 bg-sky-50 text-sky-800',
  complete: 'border-emerald-200 bg-emerald-50 text-emerald-800',
};

export const OBJECT_TYPE_LABEL_KEY: Record<DbEnrichmentObjectType, string> = {
  TABLE: 'dbEnrichment.objectType.table',
  VIEW: 'dbEnrichment.objectType.view',
  PROCEDURE: 'dbEnrichment.objectType.procedure',
  FUNCTION: 'dbEnrichment.objectType.function',
  TRIGGER: 'dbEnrichment.objectType.trigger',
};

export const ITEM_STATUS_LABEL_KEY: Record<DbEnrichmentItemStatus, string> = {
  pending: 'dbEnrichment.itemStatus.pending',
  inferred: 'dbEnrichment.itemStatus.inferred',
  'needs-review': 'dbEnrichment.itemStatus.needsReview',
  verified: 'dbEnrichment.itemStatus.verified',
  human: 'dbEnrichment.itemStatus.human',
  'out-of-scope': 'dbEnrichment.itemStatus.outOfScope',
};

export const ITEM_STATUS_BADGE_CLASS: Record<DbEnrichmentItemStatus, string> = {
  pending: 'border-slate-200 bg-slate-50 text-slate-600',
  inferred: 'border-violet-200 bg-violet-50 text-violet-700',
  'needs-review': 'border-amber-200 bg-amber-50 text-amber-800',
  verified: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  human: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  'out-of-scope': 'border-slate-200 bg-slate-100 text-slate-500',
};

export const RESOURCE_LABEL_KEY: Record<DbEnrichmentResource, string> = {
  catalog: 'dbEnrichment.resource.catalog',
  definitions: 'dbEnrichment.resource.definitions',
  triggers: 'dbEnrichment.resource.triggers',
  rowCounts: 'dbEnrichment.resource.rowCounts',
  existingComments: 'dbEnrichment.resource.existingComments',
  profiling: 'dbEnrichment.resource.profiling',
  sampleData: 'dbEnrichment.resource.sampleData',
  probeQueries: 'dbEnrichment.resource.probeQueries',
  llm: 'dbEnrichment.resource.llm',
  embeddings: 'dbEnrichment.resource.embeddings',
  queryLog: 'dbEnrichment.resource.queryLog',
};

export const RESOURCE_STATE_LABEL_KEY: Record<DbEnrichmentResourceState, string> = {
  used: 'dbEnrichment.resourceState.used',
  partial: 'dbEnrichment.resourceState.partial',
  skipped: 'dbEnrichment.resourceState.skipped',
  failed: 'dbEnrichment.resourceState.failed',
};

export const RESOURCE_STATE_BADGE_CLASS: Record<DbEnrichmentResourceState, string> = {
  used: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  partial: 'border-sky-200 bg-sky-50 text-sky-800',
  skipped: 'border-slate-200 bg-slate-100 text-slate-600',
  failed: 'border-rose-200 bg-rose-50 text-rose-700',
};

export const RESOURCE_REASON_LABEL_KEY: Record<DbEnrichmentResourceReason, string> = {
  disabled_in_settings: 'dbEnrichment.resourceReason.disabledInSettings',
  disabled_in_ai_settings: 'dbEnrichment.resourceReason.disabledInAiSettings',
  not_supported_for_dialect: 'dbEnrichment.resourceReason.notSupported',
  no_permission: 'dbEnrichment.resourceReason.noPermission',
  query_failed: 'dbEnrichment.resourceReason.queryFailed',
  none_found: 'dbEnrichment.resourceReason.noneFound',
  no_model: 'dbEnrichment.resourceReason.noModel',
  not_enabled_on_server: 'dbEnrichment.resourceReason.notEnabledOnServer',
};

export const RUN_STATUS_LABEL_KEY: Record<DbEnrichmentRunStatus, string> = {
  pending: 'dbEnrichment.runStatus.pending',
  running: 'dbEnrichment.runStatus.running',
  paused: 'dbEnrichment.runStatus.paused',
  completed: 'dbEnrichment.runStatus.completed',
  failed: 'dbEnrichment.runStatus.failed',
  cancelled: 'dbEnrichment.runStatus.cancelled',
};

export const RUN_STATUS_BADGE_CLASS: Record<DbEnrichmentRunStatus, string> = {
  pending: 'border-slate-200 bg-slate-50 text-slate-600',
  running: 'border-violet-200 bg-violet-50 text-violet-700',
  paused: 'border-amber-200 bg-amber-50 text-amber-800',
  completed: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  failed: 'border-rose-200 bg-rose-50 text-rose-700',
  cancelled: 'border-slate-200 bg-slate-100 text-slate-500',
};

export const PAUSE_REASON_LABEL_KEY: Record<DbEnrichmentPauseReason, string> = {
  tokens: 'dbEnrichment.pauseReason.tokens',
  cost: 'dbEnrichment.pauseReason.cost',
  time: 'dbEnrichment.pauseReason.time',
};

export const RUN_STAGE_LABEL_KEY: Record<DbEnrichmentRunStage, string> = {
  harvest: 'dbEnrichment.runStage.harvest',
  profile: 'dbEnrichment.runStage.profile',
  relate: 'dbEnrichment.runStage.relate',
  describe: 'dbEnrichment.runStage.describe',
  organize: 'dbEnrichment.runStage.organize',
  suggest: 'dbEnrichment.runStage.suggest',
  translate: 'dbEnrichment.runStage.translate',
  index: 'dbEnrichment.runStage.index',
  finish: 'dbEnrichment.runStage.finish',
};

export const RUN_MODE_LABEL_KEY: Record<DbEnrichmentRunMode, string> = {
  incremental: 'dbEnrichment.runMode.incremental',
  full: 'dbEnrichment.runMode.full',
};

export const BADGE_BASE_CLASS = 'inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-semibold';

export const formatPercent = (value: number | null | undefined): string => (
  value === null || value === undefined ? '—' : `${Math.round(value * 100)}%`
);

export const formatDateTime = (iso: string | null | undefined): string => {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-GB', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
};

/** A token count in thousands or millions: 950, 12.4k, 3.1M. */
export const formatTokens = (value: number): string => {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`;
  return String(Math.round(value));
};

/** An amount with its currency code; small amounts keep four decimals. */
export const formatCost = (value: number | null, currency: string): string => {
  if (value === null) return '—';
  const digits = value > 0 && value < 1 ? 4 : 2;
  return `${value.toFixed(digits)} ${currency}`;
};

/** Total cost of a run's model use; null when no model used has a price. */
export const sumUsageCost = (usage: readonly { cost: number | null }[]): number | null => (
  usage.some((row) => row.cost !== null) ? usage.reduce((sum, row) => sum + (row.cost ?? 0), 0) : null
);

/** A length of time in seconds as `m:ss`, or `h:mm:ss` past an hour. */
export const formatSeconds = (total: number): string => {
  const seconds = Math.max(0, Math.round(total));
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = String(seconds % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
};

/** Run duration as `m:ss`, or `h:mm:ss` past an hour. */
export const formatDuration = (startedAt: string | null, finishedAt: string | null): string => {
  if (!startedAt || !finishedAt) return '—';
  const seconds = Math.max(0, Math.round((new Date(finishedAt).getTime() - new Date(startedAt).getTime()) / 1000));
  if (!Number.isFinite(seconds)) return '—';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = String(seconds % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
};

/** What a description rests on, as a label. */
export const CONFIDENCE_BASIS_LABEL_KEY: Record<DbEnrichmentConfidenceBasis, string> = {
  human_authored: 'dbEnrichment.export.basisHumanAuthored',
  human_answered: 'dbEnrichment.export.basisHumanAnswered',
  existing_comment: 'dbEnrichment.export.basisExistingComment',
  template: 'dbEnrichment.export.basisTemplate',
  fk_lookup_sampled: 'dbEnrichment.export.basisFkLookupSampled',
  value_sampled: 'dbEnrichment.export.basisValueSampled',
  name_pattern_only: 'dbEnrichment.export.basisNamePatternOnly',
  value_inclusion_probe: 'dbEnrichment.export.basisValueInclusionProbe',
  definition_join: 'dbEnrichment.export.basisDefinitionJoin',
  definition_read: 'dbEnrichment.export.basisDefinitionRead',
  query_log_join: 'dbEnrichment.export.basisQueryLogJoin',
  answer_propagated: 'dbEnrichment.export.basisAnswerPropagated',
  unresolved: 'dbEnrichment.export.basisUnresolved',
};

/** #112 Phase 2 — evidence bases that are not confidence bases (structural facts and people's checks). */
const EVIDENCE_ONLY_LABEL_KEY: Record<string, string> = {
  declared_foreign_key: 'dbEnrichment.evidence.declaredForeignKey',
  name_match: 'dbEnrichment.evidence.nameMatch',
  no_probe: 'dbEnrichment.evidence.noProbe',
  grounding_failed: 'dbEnrichment.evidence.groundingFailed',
  human_verified: 'dbEnrichment.evidence.humanVerified',
};

/** The label key of an evidence basis; null for a basis this version does not know (shown as it is). */
export const evidenceLabelKey = (basis: string): string | null => (
  (CONFIDENCE_BASIS_LABEL_KEY as Record<string, string>)[basis] ?? EVIDENCE_ONLY_LABEL_KEY[basis] ?? null
);

/** #112 Phase 4c — where a domain or glossary term stands. */
export const DOMAIN_STATUS_LABEL_KEY: Record<DbEnrichmentDomainStatus, string> = {
  inferred: 'dbEnrichment.itemStatus.inferred',
  verified: 'dbEnrichment.itemStatus.verified',
  human: 'dbEnrichment.itemStatus.human',
  dismissed: 'dbEnrichment.organize.status.dismissed',
};

export const DOMAIN_STATUS_CHIP_COLOR: Record<DbEnrichmentDomainStatus, 'default' | 'accent' | 'success' | 'warning'> = {
  inferred: 'accent',
  verified: 'success',
  human: 'success',
  dismissed: 'default',
};
