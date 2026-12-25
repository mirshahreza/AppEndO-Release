import type { McpClientAccess } from '../../../../../shared/api/contracts/ai/mcpClient';

/**
 * #203 — the one table of what an outside program may call. `read`: every key. `write`: only a key
 * that may write. `never`: it needs a person, a chat or a sandbox that a program does not have. A
 * tool that is not here is `never`; the guard test fails until a new pack tool gets a line.
 * `run_operation` is `read`: the operation executor decides by the risk of the operation.
 * Tools that send a request out are `write` (#327 P3): a read key reaches the data of its user, and
 * together with a web address that data could be sent anywhere.
 */
export const INBOUND_TOOL_ACCESS: Readonly<Record<string, McpClientAccess | 'never'>> = {
  read_file: 'read',
  list_dir: 'read',
  glob_files: 'read',
  search_codebase: 'read',
  get_feature_graph: 'read',
  get_repo_map: 'read',
  git_status: 'read',
  git_diff: 'read',
  git_log: 'read',
  git_show: 'read',
  git_blame: 'read',
  get_project_standards: 'read',
  get_base_component_guide: 'read',
  get_sandbox_reference: 'read',
  get_operator_page_edit_locks: 'read',
  list_data_sources: 'read',
  describe_schema: 'read',
  query_readonly: 'read',
  query_dashboard_domain: 'read',
  data_api_list_models: 'read',
  data_api_describe_model: 'read',
  data_api_list_definitions: 'read',
  data_api_describe_definition: 'read',
  list_server_functions: 'read',
  get_server_function: 'read',
  list_jobs: 'read',
  get_job: 'read',
  list_packages: 'read',
  get_package_manifest: 'read',
  read_memory: 'read',
  list_cache_keys: 'read',
  get_cache_entry: 'read',
  find_operations: 'read',
  run_operation: 'read',
  find_skills: 'read',
  use_skill: 'read',
  find_verified_queries: 'read',
  search_help: 'read',
  get_openapi_spec: 'read',
  list_workflow_actions: 'read',

  run_tests: 'write',
  http_request: 'write',
  web_search: 'write',
  fetch_url: 'write',
  screenshot_url: 'write',
  // It takes any HTTP method.
  data_api_try: 'write',
  test_server_function: 'write',
  run_job: 'write',
  write_memory: 'write',
  evict_cache_key: 'write',
  remember_for_me: 'write',
  forget_for_me: 'write',
  // Some of these actions call other systems.
  invoke_workflow_action: 'write',

  // Drafts and changes to the code: a person applies them.
  draft_file_patch: 'never',
  draft_component_layout: 'never',
  draft_application_scaffold: 'never',
  draft_server_function: 'never',
  draft_dashboard_widget: 'never',
  draft_github_issue: 'never',
  designer_insert_palette_item: 'never',
  designer_set_prop: 'never',
  git_commit: 'never',
  git_checkout: 'never',
  git_branch: 'never',
  // #201 — shell and typecheck in a sandbox of the chat.
  verify_typecheck: 'never',
  run_command: 'never',
  // Parts of the chat itself.
  offer_form: 'never',
  propose_background_task: 'never',
  ask_clarifying_question: 'never',
  update_todo_list: 'never',
  propose_hypothesis: 'never',
  get_page_context: 'never',
  summarize_context: 'never',
  prune_tool_observations: 'never',
};

export const inboundToolAllowed = (toolName: string, access: McpClientAccess): boolean => {
  const needed = INBOUND_TOOL_ACCESS[toolName] ?? 'never';
  return needed === 'read' || (needed === 'write' && access === 'write');
};
