import type { NodeCapability } from './nodeCapabilities';
import { resolveNodeFeatures, type NodeFeature } from './nodeFeatures';

/** `every-node` routes answer on any node: probes, sign-in, install and what the login page loads. */
type RouteFeature = NodeFeature | 'every-node';

/**
 * One rule: optional methods, then a path relative to `/api`. `:name` is one segment and a trailing
 * `/**` is the path itself and everything below it.
 */
type RouteRules = readonly string[];

/**
 * Exceptions first, areas last: the first match wins, across the whole list. A core route that no
 * rule covers fails `scripts/ci/__tests__/nodeFeatureRoutes.guard.test.ts`.
 */
const ROUTE_FEATURE_RULES: ReadonlyArray<readonly [RouteFeature, RouteRules]> = [
  ['every-node', [
    '/health',
    '/ready',
    '/about',
    '/boot/**',
    '/release-info/**',
    '/project-standards',
    '/dev-session',
    '/install/**',
    '/auth/**',
    'GET /pwa/config',
    'GET /platform/runtime-config',
    'GET /platform/cultures',
    'GET /platform/culture-translations/bundle/:bundleId',
    'POST /client-diagnostics',
    'POST /csp-report',
  ]],

  ['worker', ['/jobs/**', '/scheduler/**']],

  // Parts of builder and admin areas that published apps call.
  ['apps', [
    'GET /component-designer/connectors/:id/query',
    'POST /component-designer/connectors/:id/query',
    'POST /component-designer/connectors/:id/upload-file',
    'POST /component-designer/export',
    'GET /data-api/resolve-edge-model',
    'GET /data-api/models/:id/query-surfaces/runtime',
    'POST /component-usage/hit',
    'POST /workflow-runtime/definitions/:definitionId/start',
    'GET /platform/page-bundle',
    'GET /platform/published-designer-pages/by-path',
    'GET /platform/published-shell-layouts/:shellKey',
    'GET /platform/web-fonts',
    'GET /packages/client-boot-modules',
    'GET /packages/:id/assets/**',
    'GET /packages/:id/ui/**',
    '/packages/api-connectors/proxy/**',
    'GET /pwa/icons/:slot/file',
    'GET /pwa/portal-name/:segment',
    'GET /users/:id/avatar-xs',
    '/api-catalog/user/**',
    'GET /ai/models/available',
    'GET /ai/mcp-access/me',
  ]],

  // Parts of builder areas that operate an installation.
  ['administration', [
    'GET /component-designer/drafts',
    '/functions/entity-access/**',
    'GET /workflows/definitions',
    'POST /workflows/definitions/:definitionId/disable',
    'POST /workflows/definitions/:definitionId/re-enable',
    'POST /workflows/revisions/:revisionId/reconcile-binding',
    'POST /workflows/revisions/:revisionId/retry-binding-activation',
    'POST /workflows/revisions/migrate-instances/**',
    '/workflows/secret-references/**',
  ]],

  // Parts of admin areas that write code or run free-form queries and requests.
  ['development', [
    '/data-sources/objects/**',
    '/data-sources/foreign-keys',
    'POST /data-sources/query/execute',
    'POST /http-connections/:id/call',
    'POST /http-connections/parse-spec',
    '/packages/builder/**',
    '/packages/:id/repack/**',
    '/package/export/**',
    '/package/bundle/**',
    '/ai/agent/apply',
    '/ai/agent/rollback',
    '/ai/agent/plan-approval',
    '/ai/agent/plan-repair-execute',
    '/ai/agent/proposal-feedback',
    '/ai/agent/latest-apply',
    '/ai/agent/traces/**',
    '/ai/client-components/**',
    '/ai/server-functions/**',
    '/ai/sql-console/**',
    '/ai/workflow-designer/**',
    '/ai/workspace-embeddings/**',
  ]],

  // Admin parts of areas that belong to apps.
  ['administration', [
    '/ai/admin/**',
    '/ai/agent-settings',
    '/ai/agents/**',
    '/ai/budgets',
    '/ai/cost',
    '/ai/default-capability-packs',
    '/ai/grants/**',
    '/ai/http',
    '/ai/inbound-mcp',
    '/ai/local-embeddings/**',
    '/ai/mcp-access/**',
    '/ai/mcp-clients/**',
    '/ai/mcp-servers/**',
    '/ai/models/**',
    '/ai/providers/**',
    '/ai/settings',
    '/ai/web-search',
    'PUT /eua/settings',
    '/eua/vocab-context/**',
    '/appearance/portal-defaults/**',
    'PUT /appearance/portal-theme/:portal',
    'DELETE /appearance/portal-theme/:portal',
    '/appearance/studio-default-accent',
    'POST /docs/refresh',
    '/notifications/admin/**',
    'DELETE /record-events',
    '/record-events/holds',
    '/record-events/erase',
    'GET /client-diagnostics',
  ]],

  ['development', [
    '/component-designer/**',
    '/component-usage/**',
    '/core/**',
    '/data-api/**',
    '/db-enrichment/**',
    '/dev-toolbar/**',
    '/functions/**',
    '/idea-foundry/**',
    '/libraries/**',
    '/sample-mock/**',
    '/sql-console/**',
    '/workflow-proof/**',
    '/workflows/**',
  ]],

  ['administration', [
    '/access-assistant/**',
    '/admin/**',
    '/api-catalog/**',
    '/cache/**',
    '/dashboard/**',
    '/data-sources/**',
    '/file-manager/**',
    '/http-connections/**',
    '/logs/**',
    '/mcp',
    '/package/**',
    '/package-market/**',
    '/packages/**',
    '/platform/**',
    '/pwa/**',
    '/record-policy/**',
    '/retention/**',
    '/roles/**',
    '/scope-memberships/**',
    '/settings/**',
    '/users/**',
    '/verified-queries/**',
    '/workflow-business-hours-calendar',
    '/workflow-runtime/**',
  ]],

  ['apps', [
    '/agent-tasks/**',
    '/ai/**',
    '/appearance/**',
    '/base-info/**',
    '/dashboard-canvas/**',
    '/data-export',
    '/direct-messages/**',
    '/docs/**',
    '/documents/**',
    '/eua/**',
    '/feedback/**',
    '/notifications/**',
    '/personal-inbox/**',
    '/profile/**',
    '/record-events/**',
    '/slots',
    '/user-message-dispatches/**',
    '/work-item-delegation-rules/**',
    '/work-item-saved-filters/**',
    '/workflow-hooks/**',
    '/workflow-work-items/**',
  ]],
];

type CompiledRule = { rule: string; feature: RouteFeature; method: string | null; pattern: RegExp };

const compileRule = (feature: RouteFeature, rule: string): CompiledRule => {
  const [first, second] = rule.split(' ');
  const path = second ?? first!;
  const pattern = path
    .replace(/\/\*\*$/, '(?:/.*)?')
    .replace(/:[A-Za-z]+/g, '[^/]+');
  return { rule, feature, method: second ? first! : null, pattern: new RegExp(`^${pattern}$`) };
};

const COMPILED_RULES = ROUTE_FEATURE_RULES.flatMap(([feature, rules]) => (
  rules.map((rule) => compileRule(feature, rule))
));

/** Every rule, for the guard test. */
export const NODE_FEATURE_ROUTE_RULES: readonly string[] = COMPILED_RULES.map((entry) => entry.rule);

const toApiRelativePath = (pathname: string): string => {
  const relative = (pathname.split('?')[0] ?? '').replace(/^\/api(?=\/|$)/, '');
  return relative.replace(/\/+$/, '') || '/';
};

/** The rule that covers a route, or null for a route no core rule knows. */
export const findNodeFeatureRouteRule = (
  pathname: string,
  method = 'GET',
): { rule: string; feature: RouteFeature } | null => {
  const path = toApiRelativePath(pathname);
  const verb = method.toUpperCase() === 'HEAD' ? 'GET' : method.toUpperCase();
  return COMPILED_RULES.find((entry) => (
    (!entry.method || entry.method === verb) && entry.pattern.test(path)
  )) ?? null;
};

/** Server functions, package APIs and vertical routes have no core rule: they are the apps. */
export const resolveApiRouteFeature = (pathname: string, method = 'GET'): RouteFeature => (
  findNodeFeatureRouteRule(pathname, method)?.feature ?? 'apps'
);

export const nodeServesFeature = (
  capabilities: readonly NodeCapability[],
  feature: RouteFeature,
): boolean => feature === 'every-node' || resolveNodeFeatures(capabilities).has(feature);

export const buildNodeFeatureDeniedMessage = (feature: RouteFeature): string => (
  `API route not found: this node does not offer "${feature}".`
);
