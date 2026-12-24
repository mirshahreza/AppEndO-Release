import { agentRegistry } from '../../../core/ai/agents/agentRegistry';
import { USERS_OPERATIONS } from '../../routes/users.routes.descriptions';
import { API_CATALOG_ADMIN_OPERATIONS } from '../../routes/api-catalog.routes.descriptions';
import { SCOPE_MEMBERSHIP_OPERATIONS } from '../../routes/scope-memberships.routes.descriptions';
import { BASE_INFO_OPERATIONS } from '../../routes/base-info.routes.descriptions';
import { WORK_ITEM_OPERATIONS } from '../../routes/workflow-work-items.routes.descriptions';
import { PERSONAL_INBOX_OPERATIONS } from '../../routes/personal-inbox.routes.descriptions';
import { USER_NOTIFICATION_OPERATIONS } from '../../routes/user-notifications.routes.descriptions';
import { DIRECT_MESSAGE_OPERATIONS } from '../../routes/direct-messages.routes.descriptions';
import { WORKFLOW_RUNTIME_OPERATIONS } from '../../routes/workflow-runtime.routes.descriptions';
import { JOBS_SCHEDULER_OPERATIONS } from '../../routes/jobs-scheduler.routes.descriptions';
import { LOGS_RECORD_EVENT_OPERATIONS } from '../../routes/logs-record-events.routes.descriptions';
import { FEEDBACK_OPERATIONS } from '../../routes/feedback.routes.descriptions';
import { PROFILE_OPERATIONS } from '../../routes/profile.routes.descriptions';
import { RECORD_POLICY_OPERATIONS } from '../../routes/record-policy.routes.descriptions';
import { SETTINGS_READ_OPERATIONS } from '../../routes/settings-read.routes.descriptions';
import { WORKFLOW_DEFINITION_OPERATIONS } from '../../routes/workflows.routes.descriptions';
import { DATA_INTEGRATION_OPERATIONS } from '../../routes/data-integration.routes.descriptions';
import { ADMIN_TOOL_OPERATIONS } from '../../routes/admin-tools.routes.descriptions';
import { PLATFORM_ADMIN_OPERATIONS } from '../../routes/platform-admin.routes.descriptions';
import { STUDIO_BUILDER_OPERATIONS } from '../../routes/studio-builders.routes.descriptions';
import { DATA_BUILDER_OPERATIONS } from '../../routes/data-builders.routes.descriptions';
import { DEV_TOOL_OPERATIONS } from '../../routes/dev-tools.routes.descriptions';
import { SETTINGS_ADMIN_OPERATIONS } from '../../routes/settings-admin.routes.descriptions';
import { LAYOUT_WORKFLOW_BUILDER_OPERATIONS } from '../../routes/layout-workflow-builders.routes.descriptions';
import { WORKFLOW_AUTHORING_OPERATIONS } from '../../routes/workflow-authoring.routes.descriptions';
import { VERIFIED_QUERY_OPERATIONS } from '../../routes/verified-queries.routes.descriptions';
import { MY_MEMORY_OPERATIONS } from '../../routes/my-memory.routes.descriptions';
import { MY_CHATS_OPERATIONS } from '../../routes/my-chats.routes.descriptions';
import { MCP_CLIENTS_OPERATIONS } from '../../routes/mcp-clients.routes.descriptions';
import { MY_GRANTS_OPERATIONS } from '../../routes/my-grants.routes.descriptions';
import { MY_SCHEDULES_OPERATIONS } from '../../routes/my-schedules.routes.descriptions';
import { DOCUMENTS_OPERATIONS } from '../../routes/documents.routes.descriptions';
import { AI_AGENTS_OPERATIONS } from '../../routes/ai-agents.routes.descriptions';
import { AI_COST_OPERATIONS } from '../../routes/ai-cost.routes.descriptions';
import { PACKAGE_MARKET_OPERATIONS } from '../../routes/package-market.routes.descriptions';
import { describeOperations, operationRegistry } from './operationRegistry';

/** #321 — registers the built-in operations once (Phase 1 pilot, Phase 2 waves 1 to 4, then the rest of the platform routes, #31). */
let registered = false;
let productApiCatalogOpsPromise: Promise<void> | null = null;
let packageOpsPromise: Promise<void> | null = null;

export const ensureBuiltInOperationsRegistered = (): void => {
  if (registered) return;
  registered = true;
  describeOperations([
    ...USERS_OPERATIONS,
    ...API_CATALOG_ADMIN_OPERATIONS,
    ...SCOPE_MEMBERSHIP_OPERATIONS,
    ...BASE_INFO_OPERATIONS,
    ...WORK_ITEM_OPERATIONS,
    ...PERSONAL_INBOX_OPERATIONS,
    ...USER_NOTIFICATION_OPERATIONS,
    ...DIRECT_MESSAGE_OPERATIONS,
    ...WORKFLOW_RUNTIME_OPERATIONS,
    ...JOBS_SCHEDULER_OPERATIONS,
    ...LOGS_RECORD_EVENT_OPERATIONS,
    ...FEEDBACK_OPERATIONS,
    ...PROFILE_OPERATIONS,
    ...RECORD_POLICY_OPERATIONS,
    ...SETTINGS_READ_OPERATIONS,
    ...WORKFLOW_DEFINITION_OPERATIONS,
    ...DATA_INTEGRATION_OPERATIONS,
    ...ADMIN_TOOL_OPERATIONS,
    ...PLATFORM_ADMIN_OPERATIONS,
    ...STUDIO_BUILDER_OPERATIONS,
    ...DATA_BUILDER_OPERATIONS,
    ...DEV_TOOL_OPERATIONS,
    ...SETTINGS_ADMIN_OPERATIONS,
    ...LAYOUT_WORKFLOW_BUILDER_OPERATIONS,
    ...WORKFLOW_AUTHORING_OPERATIONS,
    ...VERIFIED_QUERY_OPERATIONS,
    ...PACKAGE_MARKET_OPERATIONS,
    ...MY_MEMORY_OPERATIONS,
    ...MY_GRANTS_OPERATIONS,
    ...MCP_CLIENTS_OPERATIONS,
    ...MY_SCHEDULES_OPERATIONS,
    ...DOCUMENTS_OPERATIONS,
    ...MY_CHATS_OPERATIONS,
    ...AI_AGENTS_OPERATIONS,
    ...AI_COST_OPERATIONS,
  ]);
  productApiCatalogOpsPromise = import('./builtInProductApiCatalogOperations')
    .then(async ({ listProductBuiltInApiCatalogOperations }) => {
      describeOperations(await listProductBuiltInApiCatalogOperations());
    })
    .catch(() => undefined);
  const endLoad = agentRegistry.beginPackageLoad();
  packageOpsPromise = import('../package-runtime/packageApiCatalogLifecycle.service')
    .then(({ reloadAllInstalledPackageApiCatalogOperations }) => reloadAllInstalledPackageApiCatalogOperations())
    .catch(() => undefined)
    .finally(endLoad);
};

export const builtInOperationCount = (): number => {
  ensureBuiltInOperationsRegistered();
  return operationRegistry.list().length;
};

/** Callers that need the product and installed package operations too: both register asynchronously (#788 / #787, #262). */
export const awaitBuiltInOperationsRegistered = async (): Promise<void> => {
  ensureBuiltInOperationsRegistered();
  await Promise.all([productApiCatalogOpsPromise, packageOpsPromise]);
};
