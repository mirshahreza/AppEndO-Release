import type { NodeCapability } from './nodeCapabilities';

/**
 * What a node can offer (issue #316). Every API route, core page and assistant tool belongs to one
 * feature, so a node type can leave out what it does not need.
 *
 * - `development`: building things: designers, data modeling, SQL, code, libraries.
 * - `administration`: running an installation: users, settings, portals, packages, logs.
 * - `apps`: what people who use the published apps need, the assistant included.
 * - `worker`: the job queue and the scheduler. Every background worker starts with it.
 */
export type NodeFeature = 'development' | 'administration' | 'apps' | 'worker';

const CAPABILITY_FEATURES: Record<NodeCapability, readonly NodeFeature[]> = {
  service: ['apps'],
  platform: ['development', 'administration', 'apps'],
  administration: ['administration', 'apps'],
  worker: ['worker'],
};

export const resolveNodeFeatures = (
  capabilities: readonly NodeCapability[],
): ReadonlySet<NodeFeature> => (
  new Set(capabilities.flatMap((capability) => CAPABILITY_FEATURES[capability]))
);

export const ALL_NODE_FEATURES: readonly NodeFeature[] = ['development', 'administration', 'apps', 'worker'];

/** Whether the page belongs to something this node leaves out. Package and designer pages never do. */
export const isPageLeftOut = (pageKey: string, nodeFeatures: readonly NodeFeature[]): boolean => {
  const feature = CORE_PAGE_FEATURES[pageKey];
  return feature !== undefined && !nodeFeatures.includes(feature);
};

/** Feature of every core page, by pageKey. */
export const CORE_PAGE_FEATURES: Readonly<Record<string, NodeFeature>> = {
  'base-components': 'development',
  'client-components': 'development',
  'data-studio': 'development',
  'db-enrichment': 'development',
  'dev-reference': 'development',
  'idea-foundry': 'development',
  libraries: 'development',
  'server-functions': 'development',
  'sql-console': 'development',

  appearance: 'administration',
  'base-info': 'administration',
  cache: 'administration',
  'chat-history': 'administration',
  dashboard: 'apps',
  'file-manager': 'administration',
  'geographic-divisions': 'administration',
  'in-app-notifications': 'administration',
  jobs: 'administration',
  logs: 'administration',
  'organization-chart': 'administration',
  'package-manager': 'administration',
  'package-market': 'administration',
  'platform-navigations': 'administration',
  'platform-portals': 'administration',
  'platform-transfer': 'administration',
  'record-events': 'administration',
  roles: 'administration',
  'scheduled-tasks': 'administration',
  settings: 'administration',
  sources: 'administration',
  'studio-insights-ops': 'administration',
  'studio-insights-people': 'administration',
  'studio-insights-work': 'administration',
  users: 'administration',
  // Runs and failed steps are operated here too; authoring is closed by its API routes.
  workflows: 'administration',

  'feedback-inbox': 'apps',
  'my-apis': 'apps',
  'my-feedback': 'apps',
  'my-inbox': 'apps',
  'page-comments': 'apps',
};

const toolsOf = (feature: NodeFeature, names: readonly string[]): Array<[string, NodeFeature]> => (
  names.map((name) => [name, feature])
);

/** Feature of every built-in assistant tool. The assistant itself belongs to the apps. */
export const ASSISTANT_TOOL_FEATURES: Readonly<Record<string, NodeFeature>> = Object.fromEntries([
  ...toolsOf('development', [
    // Workspace files, code and Git.
    'read_file', 'list_dir', 'glob_files', 'draft_file_patch',
    'search_codebase', 'get_feature_graph', 'get_repo_map', 'delegate_research',
    'git_status', 'git_diff', 'git_log', 'git_show', 'git_blame', 'git_commit', 'git_checkout', 'git_branch',
    'draft_github_issue', 'run_tests', 'verify_typecheck', 'run_command',
    'get_project_standards', 'get_base_component_guide', 'get_sandbox_reference', 'get_operator_page_edit_locks',
    'read_memory', 'write_memory', 'propose_hypothesis',
    // Designers, server functions, data modeling and free SQL.
    'draft_component_layout', 'draft_application_scaffold', 'draft_server_function', 'draft_dashboard_widget',
    'designer_insert_palette_item', 'designer_set_prop',
    'list_server_functions', 'get_server_function', 'test_server_function',
    'data_api_list_models', 'data_api_describe_model', 'data_api_list_definitions',
    'data_api_describe_definition', 'data_api_try',
    'describe_schema', 'query_readonly',
  ]),
  ...toolsOf('administration', [
    'list_data_sources',
    'list_jobs', 'get_job', 'run_job',
    'list_packages', 'get_package_manifest',
    'list_cache_keys', 'get_cache_entry', 'evict_cache_key',
    'list_workflow_actions', 'invoke_workflow_action',
    'http_request',
  ]),
  ...toolsOf('apps', [
    'find_operations', 'offer_form', 'run_operation', 'get_openapi_spec',
    'find_skills', 'use_skill', 'propose_background_task',
    'find_verified_queries', 'query_dashboard_domain',
    'remember_for_me', 'forget_for_me', 'search_help',
    'get_page_context', 'summarize_context', 'ask_clarifying_question', 'update_todo_list',
    'web_search', 'fetch_url', 'screenshot_url',
    'prune_tool_observations',
    'artifact_read_range', 'artifact_tail', 'artifact_search', 'artifact_list_errors',
  ]),
]);
