import { existsSync } from 'node:fs';
import path from 'path';

/** Single on-disk working directory for all app filesystem artifacts. */
export const WORKSPACE_ROOT = 'workspace';

export const runtimeDirs = {
  root: WORKSPACE_ROOT,
  workspace: WORKSPACE_ROOT,
  /** Shared atomic-write / helper temp for every workspace module — safe to gitignore. */
  workspaceTemp: path.join(WORKSPACE_ROOT, 'temp'),
  workspaceAssets: path.join(WORKSPACE_ROOT, 'assets'),
  serverFunctions: path.join(WORKSPACE_ROOT, 'server-functions'),
  serverFunctionsCustom: path.join(WORKSPACE_ROOT, 'server-functions', 'custom'),
  serverFunctionsBuiltin: path.join(WORKSPACE_ROOT, 'server-functions', 'builtin'),
  serverFunctionsLocks: path.join(WORKSPACE_ROOT, 'server-functions', 'locks'),
  designer: path.join(WORKSPACE_ROOT, 'designer'),
  designerDrafts: path.join(WORKSPACE_ROOT, 'designer', 'drafts'),
  designerSnapshots: path.join(WORKSPACE_ROOT, 'designer', 'snapshots'),
  designerPreviewLogs: path.join(WORKSPACE_ROOT, 'designer', 'preview-logs'),
  designerExports: path.join(WORKSPACE_ROOT, 'designer', 'exports'),
  platformRegistry: path.join(WORKSPACE_ROOT, 'platform-registry'),
  edgeModels: path.join(WORKSPACE_ROOT, 'edge-models'),
  edgeApis: path.join(WORKSPACE_ROOT, 'edge-apis'),
  edgeModelStudioMeta: path.join(WORKSPACE_ROOT, 'edge-model-studio-meta'),
  /** Auto-imported models for machine-local data sources — gitignored overlay, merged at runtime. */
  edgeModelsLocal: path.join(WORKSPACE_ROOT, 'local', 'edge-models'),
  edgeModelStudioMetaLocal: path.join(WORKSPACE_ROOT, 'local', 'edge-model-studio-meta'),
  edgeModelsLocks: path.join(WORKSPACE_ROOT, 'edge-models', 'locks'),
  edgeApisLocks: path.join(WORKSPACE_ROOT, 'edge-apis', 'locks'),
  edgeModelStudioMetaLocks: path.join(WORKSPACE_ROOT, 'edge-model-studio-meta', 'locks'),
  edgeModelsLocalLocks: path.join(WORKSPACE_ROOT, 'local', 'edge-models', 'locks'),
  edgeModelStudioMetaLocalLocks: path.join(WORKSPACE_ROOT, 'local', 'edge-model-studio-meta', 'locks'),
  recordPolicies: path.join(WORKSPACE_ROOT, 'record-policies'),
  recordPoliciesLocks: path.join(WORKSPACE_ROOT, 'record-policies', 'locks'),
  recordPolicyBindings: path.join(WORKSPACE_ROOT, 'record-policy-bindings'),
  recordPolicyBindingsLocks: path.join(WORKSPACE_ROOT, 'record-policy-bindings', 'locks'),
  querySurfaceBindings: path.join(WORKSPACE_ROOT, 'query-surface-bindings'),
  querySurfaceBindingsLocks: path.join(WORKSPACE_ROOT, 'query-surface-bindings', 'locks'),
  appearancePresets: path.join(WORKSPACE_ROOT, 'appearance'),
  appearancePresetsLocks: path.join(WORKSPACE_ROOT, 'appearance', 'locks'),
  sqlConsole: path.join(WORKSPACE_ROOT, 'sql-console'),
  sqlConsoleLocks: path.join(WORKSPACE_ROOT, 'sql-console', 'locks'),
  httpConnections: path.join(WORKSPACE_ROOT, 'http-connections'),
  httpConnectionsLocks: path.join(WORKSPACE_ROOT, 'http-connections', 'locks'),
  endo: path.join(WORKSPACE_ROOT, 'endo'),
  /** @deprecated EndOP-era path; prefer resolveEndoWorkspaceDir(). */
  endoLegacyEndop: path.join(WORKSPACE_ROOT, 'endop'),
  /** @deprecated AppEndoo-era path; prefer resolveEndoWorkspaceDir(). */
  endoLegacyAppendoo: path.join(WORKSPACE_ROOT, 'appendoo'),
  models: path.join(WORKSPACE_ROOT, 'models'),
  modelsEmbeddings: path.join(WORKSPACE_ROOT, 'models', 'embeddings'),
  platform: path.join(WORKSPACE_ROOT, 'platform'),
  platformFonts: path.join(WORKSPACE_ROOT, 'platform', 'fonts'),
  platformPwa: path.join(WORKSPACE_ROOT, 'platform', 'pwa'),
  feedbackAttachments: path.join(WORKSPACE_ROOT, 'feedback-attachments'),
  directMessageAttachments: path.join(WORKSPACE_ROOT, 'direct-message-attachments'),
  /** #31 — File Store bytes (`base_files.storage_key`). */
  files: path.join(WORKSPACE_ROOT, 'files'),
} as const;

export const EDGE_MODELS_INDEX_PATH = path.join(runtimeDirs.edgeModels, 'index.json');
export const EDGE_APIS_INDEX_PATH = path.join(runtimeDirs.edgeApis, 'index.json');
export const EDGE_MODEL_STUDIO_META_INDEX_PATH = path.join(runtimeDirs.edgeModelStudioMeta, 'index.json');
export const RECORD_POLICIES_INDEX_PATH = path.join(runtimeDirs.recordPolicies, 'index.json');
export const SQL_CONSOLE_COLLECTIONS_INDEX_PATH = path.join(runtimeDirs.sqlConsole, 'collections.json');
export const HTTP_CONNECTIONS_INDEX_PATH = path.join(runtimeDirs.httpConnections, 'index.json');
export const HTTP_WORKSHOP_COLLECTIONS_INDEX_PATH = path.join(runtimeDirs.httpConnections, 'collections.json');

export const SERVER_FUNCTIONS_INDEX_PATH = path.join(runtimeDirs.serverFunctions, 'index.json');

/** Committed product models use this data source id. Other sources go to the local overlay. */
export const PRODUCT_EDGE_MODEL_DATA_SOURCE_ID = 'ds_default_local';

/**
 * Committed platform Ops Insights models (em_ops_*) use this machine-neutral id, which means "this
 * instance's default data source". It is not the product id on purpose: ops models read some of
 * the same tables as product models, and sharing (data source, table) would make the duplicate
 * collapse delete the product model.
 */
export const OPS_EDGE_MODEL_DATA_SOURCE_ID = 'ds_ops_default';

export const isProductEdgeModelDataSourceId = (dataSourceId: string): boolean => (
  dataSourceId === PRODUCT_EDGE_MODEL_DATA_SOURCE_ID
);

export const EDGE_MODELS_LOCAL_INDEX_PATH = path.join(runtimeDirs.edgeModelsLocal, 'index.json');
export const EDGE_MODEL_STUDIO_META_LOCAL_INDEX_PATH = path.join(
  runtimeDirs.edgeModelStudioMetaLocal,
  'index.json',
);

/** #201 — prefer workspace/endo; fall back through EndOP and AppEndoo workspace dirs. */
export function resolveEndoWorkspaceDir(): string {
  if (existsSync(runtimeDirs.endo)) return runtimeDirs.endo;
  if (existsSync(runtimeDirs.endoLegacyEndop)) return runtimeDirs.endoLegacyEndop;
  if (existsSync(runtimeDirs.endoLegacyAppendoo)) return runtimeDirs.endoLegacyAppendoo;
  return runtimeDirs.endo;
}
