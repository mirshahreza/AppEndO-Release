/**
 * API catalog for EndO (#321, specs/api-catalog). Shared, serializable part of the
 * description contract and the admin API DTOs. Server-only behavior (request building,
 * composite steps) lives next to the operation registry.
 */

export const OPERATION_RISKS = ['read', 'write', 'sensitive'] as const;
export type OperationRisk = typeof OPERATION_RISKS[number];

export const OPERATION_TAGS = ['idempotent', 'destructive', 'open-world'] as const;
export type OperationTag = typeof OPERATION_TAGS[number];

export const OPERATION_HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;
export type OperationHttpMethod = typeof OPERATION_HTTP_METHODS[number];

export type OperationJsonSchemaProperty = {
  type: 'string' | 'number' | 'integer' | 'boolean' | 'array' | 'object';
  description: string;
  enum?: readonly (string | number)[];
  items?: { type: 'string' | 'number' | 'integer' | 'boolean' };
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  format?: 'email';
};

/** JSON schema of an operation's arguments: one flat object, every field described. */
export type OperationInputSchema = {
  type: 'object';
  properties: Record<string, OperationJsonSchemaProperty>;
  required?: readonly string[];
  additionalProperties: false;
};

export type OperationRoute = {
  method: OperationHttpMethod;
  /** Full Express path, e.g. `/api/users/:id`. */
  path: string;
};

/**
 * The page or form an operation comes from, when one exists. `path` is the portal page URL.
 * `form`: a CRUD Set create or edit form on that page calls the route (`formLabel` is its label).
 * `page`: only the page's list, read-one or delete calls it.
 */
export type OperationSource = {
  kind: 'page' | 'form';
  portal: string;
  pageKey: string;
  path: string;
  formLabel?: string;
};

/** The description contract every operation declares next to its route. */
export type OperationDescription = {
  /** `<catalog>.<area>.<action>`, e.g. `core.users.create`. */
  id: string;
  catalogId: string;
  /** Every route the operation calls (a composite operation calls more than one). */
  routes: readonly OperationRoute[];
  /** English, one sentence: what it does. */
  summary: string;
  /** English: when to use it. */
  purpose: string;
  /** Translation key of the title shown on the approval card and in Settings. */
  titleKey: string;
  /** Translation key of example prompts, one per line. */
  examplesKey: string;
  input: OperationInputSchema;
  output?: { fields: ReadonlyArray<{ name: string; description: string }> };
  risk: OperationRisk;
  tags?: readonly OperationTag[];
  /** Entity this operation finds by name or title (lookup companion). */
  lookupFor?: string;
  /** Extra argument names to redact in logs and on the approval card. */
  secretFields?: readonly string[];
  /**
   * The page or form this operation comes from. Usually left out in code: the catalog attaches it
   * when listing, from the published pages whose CRUD Set calls one of the operation's routes.
   */
  source?: OperationSource;
};

const RISK_ORDER: Record<OperationRisk, number> = { read: 0, write: 1, sensitive: 2 };

export const isOperationRisk = (value: unknown): value is OperationRisk => (
  typeof value === 'string' && (OPERATION_RISKS as readonly string[]).includes(value)
);

export const compareRisk = (left: OperationRisk, right: OperationRisk): number => RISK_ORDER[left] - RISK_ORDER[right];

/** The stricter of two risks; `null` / `undefined` never loosens. */
export const maxRisk = (base: OperationRisk, other: OperationRisk | null | undefined): OperationRisk => (
  other && compareRisk(other, base) > 0 ? other : base
);

export const BUILT_IN_CATALOG_ID = 'core';

/** APIs made at runtime (published Data APIs and described Server Functions). Always attached, like `core`. */
export const RUNTIME_CATALOG_ID = 'runtime';

/** Installed vertical package catalogs (IDs match package manifest at install time). */
export const PKG_VERTICAL_PRIMARY_CATALOG_ID = 'pkg-vertical-primary';

export const PKG_VERTICAL_SECONDARY_CATALOG_ID = 'pkg-vertical-secondary';

// ── Operation versioning (#31 Phase 2, decision 25) ──────────────────────────────────────────

/** One input field as a saved reference depends on it (descriptions are left out on purpose). */
export type OperationContractField = {
  name: string;
  type: OperationJsonSchemaProperty['type'];
  /** Item type of an array field. */
  items?: string;
  enum?: readonly (string | number)[];
  required: boolean;
};

/**
 * The parts of an operation that a saved reference (a scheduled action, a workflow step, a verified
 * query) depends on. Canonical: routes as sorted `METHOD shape` keys, fields sorted by name.
 */
export type OperationContract = {
  id: string;
  routes: readonly string[];
  risk: OperationRisk;
  fields: readonly OperationContractField[];
};

/**
 * An operation saved to run later. The contract it was saved against travels with it, so the run
 * can tell an additive change (still runs) from a breaking one (does not run; the owner is told).
 */
export type SavedOperationReference = {
  operationId: string;
  arguments: Record<string, unknown>;
  contract: OperationContract;
  /** Short SHA-256 of the canonical contract JSON. */
  contractHash: string;
  savedAt: string;
};

export const SAVED_OPERATION_MISMATCH_REASONS = ['missing', 'breaking_change', 'not_visible', 'invalid_arguments'] as const;
export type SavedOperationMismatchReason = typeof SAVED_OPERATION_MISMATCH_REASONS[number];

export type SavedOperationReferenceCheck =
  | { ok: true }
  | { ok: false; reason: SavedOperationMismatchReason; detail: string[] };

// ── Admin API DTOs ────────────────────────────────────────────────────────────────────────────

export type ApiCatalogOwnerKind = 'system' | 'org' | 'personal';
export type ApiCatalogSourceKind = 'internal' | 'openapi' | 'mcp';

export type ApiCatalogDto = {
  id: string;
  slug: string;
  titleKey: string;
  ownerKind: ApiCatalogOwnerKind;
  sourceKind: ApiCatalogSourceKind;
  packageId: string | null;
  attached: boolean;
  operationCount: number;
  updatedAt: string | null;
};

export type ApiCatalogSettingsDto = {
  enabled: boolean;
  catalogs: ApiCatalogDto[];
};

export type ApiCatalogOperationDto = {
  id: string;
  catalogId: string;
  titleKey: string;
  summary: string;
  method: OperationHttpMethod;
  path: string;
  risk: OperationRisk;
  effectiveRisk: OperationRisk;
  disabled: boolean;
  overrideRisk: OperationRisk | null;
};

export type ApiCatalogOperationOverrideInput = {
  disabled: boolean;
  risk: OperationRisk | null;
};

/** `pre_approved`: a background write the user allowed ahead of time in its grant (#243), or by a key that may write (#203). */
export type ApiCatalogCallApproval = 'none' | 'approved' | 'pre_approved' | 'denied' | 'timeout';
/** `replayed`: an idempotency key matched an earlier success, so nothing ran again (#582). */
export type ApiCatalogCallOutcome = 'ok' | 'refused' | 'error' | 'replayed';

export type ApiCatalogCallLogRowDto = {
  id: string;
  userId: number;
  username: string | null;
  chatSessionId: string | null;
  /** #203 — the outside program it ran for. */
  programName: string | null;
  operationId: string;
  argsRedacted: string | null;
  approval: ApiCatalogCallApproval;
  outcome: ApiCatalogCallOutcome;
  statusCode: number | null;
  durationMs: number | null;
  createdAt: string;
};

export type ApiCatalogCallLogQuery = {
  page?: number;
  pageSize?: number;
  userId?: number;
  operationId?: string;
  outcome?: ApiCatalogCallOutcome;
};

export type ApiCatalogCallLogPageDto = {
  items: ApiCatalogCallLogRowDto[];
  totalCount: number;
  page: number;
  pageSize: number;
};

// ── Call limits: idempotency keys and quotas (#582) ───────────────────────────────────────────

/** How long a successful change stays replayable under its idempotency key. */
export const API_CATALOG_IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;
export const API_CATALOG_IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;

export const API_CATALOG_QUOTA_SCOPE_KINDS = ['everyone', 'role', 'user'] as const;
export type ApiCatalogQuotaScopeKind = typeof API_CATALOG_QUOTA_SCOPE_KINDS[number];

/** `operation`: EndO run_operation calls (pattern = operation id). `proxy`: outbound proxy calls (pattern = catalog id). */
export const API_CATALOG_QUOTA_TARGETS = ['operation', 'proxy'] as const;
export type ApiCatalogQuotaTarget = typeof API_CATALOG_QUOTA_TARGETS[number];

/** `*`, an exact id, or a prefix ending in `.*` (for example `core.users.*`). */
export const API_CATALOG_QUOTA_PATTERN = /^(\*|[A-Za-z0-9_-]+(?:[.:][A-Za-z0-9_-]+)*(?:\.\*)?)$/;
export const API_CATALOG_QUOTA_MAX_WINDOW_SECONDS = 31 * 24 * 60 * 60;

export type ApiCatalogQuotaInput = {
  scopeKind: ApiCatalogQuotaScopeKind;
  /** Role name for `role`, user id for `user`, empty for `everyone`. */
  scopeValue: string;
  target: ApiCatalogQuotaTarget;
  pattern: string;
  maxCalls: number;
  windowSeconds: number;
  enabled: boolean;
};

export type ApiCatalogQuotaDto = ApiCatalogQuotaInput & {
  id: string;
  updatedAt: string | null;
};

// ── External connections (phase 5, #321) ───────────────────────────────────────────────────────

export const API_CATALOG_CONNECTION_GRANTEE_KINDS = ['user', 'role', 'org'] as const;
export type ApiCatalogConnectionGranteeKind = typeof API_CATALOG_CONNECTION_GRANTEE_KINDS[number];

export const API_CATALOG_CONNECTION_ENVIRONMENTS = ['sandbox', 'production'] as const;
export type ApiCatalogConnectionEnvironment = typeof API_CATALOG_CONNECTION_ENVIRONMENTS[number];

export const API_CATALOG_CONNECTION_STATUSES = ['connected', 'expired', 'disconnected'] as const;
export type ApiCatalogConnectionStatus = typeof API_CATALOG_CONNECTION_STATUSES[number];

export const API_CATALOG_CONNECTION_AUTH_KINDS = ['oauth2_auth_code', 'api_key', 'none'] as const;
export type ApiCatalogConnectionAuthKind = typeof API_CATALOG_CONNECTION_AUTH_KINDS[number];

export const isApiCatalogConnectionGranteeKind = (value: unknown): value is ApiCatalogConnectionGranteeKind => (
  typeof value === 'string' && (API_CATALOG_CONNECTION_GRANTEE_KINDS as readonly string[]).includes(value)
);

export const isApiCatalogConnectionEnvironment = (value: unknown): value is ApiCatalogConnectionEnvironment => (
  typeof value === 'string' && (API_CATALOG_CONNECTION_ENVIRONMENTS as readonly string[]).includes(value)
);

export const isApiCatalogConnectionStatus = (value: unknown): value is ApiCatalogConnectionStatus => (
  typeof value === 'string' && (API_CATALOG_CONNECTION_STATUSES as readonly string[]).includes(value)
);

export const isApiCatalogConnectionAuthKind = (value: unknown): value is ApiCatalogConnectionAuthKind => (
  typeof value === 'string' && (API_CATALOG_CONNECTION_AUTH_KINDS as readonly string[]).includes(value)
);

export const API_CATALOG_CONNECTION_FAMILY_AUTH_KINDS = ['oauth2_auth_code', 'api_key'] as const;
export type ApiCatalogConnectionFamilyAuthKind = typeof API_CATALOG_CONNECTION_FAMILY_AUTH_KINDS[number];

export type ApiCatalogOAuth2ConnectionFamilyConfig = {
  clientId: string;
  authorizationUrl: string;
  tokenUrl: string;
  scopes: readonly string[];
  usePkce: boolean;
};

export type ApiCatalogApiKeyConnectionFamilyConfig = {
  headerName: string;
};

export type ApiCatalogConnectionFamilyConfig =
  | ApiCatalogOAuth2ConnectionFamilyConfig
  | ApiCatalogApiKeyConnectionFamilyConfig;

export type ApiCatalogConnectionFamilyDto = {
  id: string;
  catalogId: string;
  slug: string;
  titleKey: string;
  authKind: ApiCatalogConnectionFamilyAuthKind;
  baseUrl: string;
  config: ApiCatalogConnectionFamilyConfig;
  enabled: boolean;
  hasAdminSecret: boolean;
  createdAt: string | null;
  updatedAt: string | null;
};

/** User-visible connection row — never includes vault secrets. */
export const API_CATALOG_OAUTH_MESSAGE_TYPE = 'appendo-api-catalog-oauth' as const;

export type ApiCatalogOAuthSessionStatus = {
  status: 'pending' | 'complete' | 'error';
  connectionId?: string;
  error?: string;
};

export type ApiCatalogOAuthMessage = {
  type: typeof API_CATALOG_OAUTH_MESSAGE_TYPE;
  sessionId: string;
} & ApiCatalogOAuthSessionStatus;

export type ApiCatalogUserConnectionFamilyDto = {
  id: string;
  slug: string;
  titleKey: string;
  authKind: ApiCatalogConnectionFamilyAuthKind;
};

export type ApiCatalogUserConnectionDto = {
  id: string;
  familyId: string | null;
  catalogId: string;
  environment: ApiCatalogConnectionEnvironment;
  authKind: ApiCatalogConnectionAuthKind;
  status: ApiCatalogConnectionStatus;
  label: string | null;
  connectedAt: string | null;
  expiresAt: string | null;
};
