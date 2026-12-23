/**
 * Platform modules a trusted package server module may import as `appendo-host:<path>`.
 *
 * The key is the path the package writes after `appendo-host:`. Each loader is a static `import()`
 * so the production server bundle keeps the module. A specifier that is not listed here fails the
 * load: a package needs a new entry before it can use another platform module.
 *
 * This is the one server surface every package gets; no package has a list of its own (#111).
 * Type-only modules are listed too, so a package can name them without a special case.
 */
type HostModuleLoader = () => Promise<Record<string, unknown>>;

export const PACKAGE_SERVER_HOST_MODULES: Readonly<Record<string, HostModuleLoader>> = {
  'scripts/deploy/bootstrapPlan.ts': () => import('../../../../scripts/deploy/bootstrapPlan'),
  'scripts/deploy/resolveDeployRoot.ts': () => import('../../../../scripts/deploy/resolveDeployRoot'),
  'src/core/ai/AiManager.ts': () => import('../../../core/ai/AiManager'),
  'src/core/ai/tools/pathAllowlist.ts': () => import('../../../core/ai/tools/pathAllowlist'),
  'src/core/database/EdgeDbRouter.ts': () => import('../../../core/database/EdgeDbRouter'),
  'src/core/logging/Logger.ts': () => import('../../../core/logging/Logger'),
  'src/core/platform-registry/PlatformRegistryFileStore.ts': () => import('../../../core/platform-registry/PlatformRegistryFileStore'),
  'src/core/platform-registry/platformRegistryPaths.ts': () => import('../../../core/platform-registry/platformRegistryPaths'),
  'src/lib/utils.ts': () => import('../../../lib/utils'),
  'src/server/config/apiExposure.ts': () => import('../../config/apiExposure'),
  'src/server/config/env.ts': () => import('../../config/env'),
  'src/server/config/settingsFile.ts': () => import('../../config/settingsFile'),
  'src/server/constants/auth.ts': () => import('../../constants/auth'),
  'src/server/db/controlPlaneDatabase.ts': () => import('../../db/controlPlaneDatabase'),
  'src/server/db/controlPlaneDbValues.ts': () => import('../../db/controlPlaneDbValues'),
  'src/server/db/controlPlaneRawSql.ts': () => import('../../db/controlPlaneRawSql'),
  'src/server/db/controlPlaneSequelize.ts': () => import('../../db/controlPlaneSequelize'),
  'src/server/db/controlPlaneSqlServerUnicode.ts': () => import('../../db/controlPlaneSqlServerUnicode'),
  'src/server/db/controlPlaneTableModel.ts': () => import('../../db/controlPlaneTableModel'),
  'src/server/db/dataSourcesStore.ts': () => import('../../db/dataSourcesStore'),
  'src/server/db/mssqlControlPlaneConfig.ts': () => import('../../db/mssqlControlPlaneConfig'),
  'src/server/db/sqlIdList.ts': () => import('../../db/sqlIdList'),
  'src/server/db/sqlServerDeadlockRetry.ts': () => import('../../db/sqlServerDeadlockRetry'),
  'src/server/domain/base-info/baseInfoCultureTextSequelizeModel.ts': () => import('../../domain/base-info/baseInfoCultureTextSequelizeModel'),
  'src/server/domain/base-info/baseInfoCultureTranslationStore.ts': () => import('../../domain/base-info/baseInfoCultureTranslationStore'),
  'src/server/domain/base-info/baseInfoListMapping.ts': () => import('../../domain/base-info/baseInfoListMapping'),
  'src/server/domain/base-info/baseInfoPathResolve.ts': () => import('../../domain/base-info/baseInfoPathResolve'),
  'src/server/domain/base-info/baseInfoSequelizeModels.ts': () => import('../../domain/base-info/baseInfoSequelizeModels'),
  'src/server/domain/base-info/treeRepository.ts': () => import('../../domain/base-info/treeRepository'),
  'src/server/domain/package-domain/installStateRepository.ts': () => import('../../domain/package-domain/installStateRepository'),
  'src/server/domain/perf/performanceRuntime.ts': () => import('../../domain/perf/performanceRuntime'),
  'src/server/domain/perf/poolAcquireTimeout.ts': () => import('../../domain/perf/poolAcquireTimeout'),
  'src/server/domain/perf/ttlCache.ts': () => import('../../domain/perf/ttlCache'),
  'src/server/domain/platform/routeBindingRepository.ts': () => import('../../domain/platform/routeBindingRepository'),
  'src/server/domain/platform/shellRepository.ts': () => import('../../domain/platform/shellRepository'),
  'src/server/domain/record-events/emitRecordEvent.ts': () => import('../../domain/record-events/emitRecordEvent'),
  'src/server/domain/record-events/platformHistoryMarks.ts': () => import('../../domain/record-events/platformHistoryMarks'),
  'src/server/domain/record-events/queryRecordEvents.ts': () => import('../../domain/record-events/queryRecordEvents'),
  'src/server/domain/security/credentialVault/credentialVault.ts': () => import('../../domain/security/credentialVault/credentialVault'),
  'src/server/domain/users/userQueryHelpers.ts': () => import('../../domain/users/userQueryHelpers'),
  'src/server/domain/users/userRolesCache.ts': () => import('../../domain/users/userRolesCache'),
  'src/server/domain/users/userSequelizeModels.ts': () => import('../../domain/users/userSequelizeModels'),
  'src/server/domain/users/usernameLookup.ts': () => import('../../domain/users/usernameLookup'),
  'src/server/errors/HttpError.ts': () => import('../../errors/HttpError'),
  'src/server/errors/sqlServerUserError.ts': () => import('../../errors/sqlServerUserError'),
  'src/server/middleware/auth.middleware.ts': () => import('../../middleware/auth.middleware'),
  'src/server/middleware/builtInFunctionAccess.middleware.ts': () => import('../../middleware/builtInFunctionAccess.middleware'),
  'src/server/middleware/rateLimit.ts': () => import('../../middleware/rateLimit'),
  'src/server/middleware/usersListAccess.middleware.ts': () => import('../../middleware/usersListAccess.middleware'),
  'src/server/services/ai/fieldAssistModelResolver.ts': () => import('../ai/fieldAssistModelResolver'),
  'src/server/services/ai/mcp/mcpUrlGuard.ts': () => import('../ai/mcp/mcpUrlGuard'),
  'src/server/services/api-catalog/operationRegistry.ts': () => import('../api-catalog/operationRegistry'),
  'src/server/services/attributes/sessionContext.service.ts': () => import('../attributes/sessionContext.service'),
  'src/server/services/attributes/sessionContextCache.ts': () => import('../attributes/sessionContextCache'),
  'src/server/services/attributes/sessionContextTypes.ts': () => import('../attributes/sessionContextTypes'),
  'src/server/services/auth.service.ts': () => import('../auth.service'),
  'src/server/services/auth/authSettings.service.ts': () => import('../auth/authSettings.service'),
  'src/server/services/baseInfoOptionsCache.ts': () => import('../baseInfoOptionsCache'),
  'src/server/services/data-api/dataApiFieldEnrichment.ts': () => import('../data-api/dataApiFieldEnrichment'),
  'src/server/services/data-api/dataApiListCount.ts': () => import('../data-api/dataApiListCount'),
  'src/server/services/data-api/dataApiPublishedRuntime.ts': () => import('../data-api/dataApiPublishedRuntime'),
  'src/server/services/data-api/dataApiQuery.ts': () => import('../data-api/dataApiQuery'),
  'src/server/services/data-api/dataApiRequestBody.ts': () => import('../data-api/dataApiRequestBody'),
  'src/server/services/data-api/dataApiRuntimePolicy.ts': () => import('../data-api/dataApiRuntimePolicy'),
  'src/server/services/data-api/dataApiVerticalExtension.ts': () => import('../data-api/dataApiVerticalExtension'),
  'src/server/services/data-api/edgeApiStore.ts': () => import('../data-api/edgeApiStore'),
  'src/server/services/data-api/edgeModelService.ts': () => import('../data-api/edgeModelService'),
  'src/server/services/data-api/edgeModelStore.ts': () => import('../data-api/edgeModelStore'),
  'src/server/services/data-api/edgeModelStudioMetaStore.ts': () => import('../data-api/edgeModelStudioMetaStore'),
  'src/server/services/data-api/sequelize/edgeSequelizeFactory.ts': () => import('../data-api/sequelize/edgeSequelizeFactory'),
  'src/server/services/data-api/sequelize/typeMapping.ts': () => import('../data-api/sequelize/typeMapping'),
  'src/server/services/data-sources.service.ts': () => import('../data-sources.service'),
  'src/server/services/http-connections/outboundHttpCall.ts': () => import('../http-connections/outboundHttpCall'),
  'src/server/services/messaging/sendSms.ts': () => import('../messaging/sendSms'),
  'src/server/services/notifications/notificationDispatch.ts': () => import('../notifications/notificationDispatch'),
  'src/server/services/package-runtime/packageSessionContext.service.ts': () => import('./packageSessionContext.service'),
  'src/server/services/platform-git/gitCredentialStore.ts': () => import('../platform-git/gitCredentialStore'),
  'src/server/services/platform/platformRuntimeConfig.service.ts': () => import('../platform/platformRuntimeConfig.service'),
  'src/server/services/record-policy/applyRecordPolicies.ts': () => import('../record-policy/applyRecordPolicies'),
  'src/server/services/record-policy/recordScopeBypass.ts': () => import('../record-policy/recordScopeBypass'),
  'src/server/services/record-policy/sessionScope.service.ts': () => import('../record-policy/sessionScope.service'),
  'src/server/services/record-policy/whereMerge.ts': () => import('../record-policy/whereMerge'),
  'src/server/setup/deployServerBoot.ts': () => import('../../setup/deployServerBoot'),
  'src/server/types/requestContext.ts': () => import('../../types/requestContext'),
  'src/server/utils/asyncHandler.ts': () => import('../../utils/asyncHandler'),
  'src/server/utils/authCookieSecure.ts': () => import('../../utils/authCookieSecure'),
  'src/server/utils/authCookies.ts': () => import('../../utils/authCookies'),
  'src/server/utils/bcryptAsync.ts': () => import('../../utils/bcryptAsync'),
  'src/server/utils/controllerHttp.ts': () => import('../../utils/controllerHttp'),
  'src/server/utils/dataSourceSchemaIntrospection.ts': () => import('../../utils/dataSourceSchemaIntrospection'),
  'src/server/utils/requestContext.ts': () => import('../../utils/requestContext'),
  'src/server/utils/sqlSchemaSemantics.ts': () => import('../../utils/sqlSchemaSemantics'),
  'src/shared/api/contracts/client-context/index.ts': () => import('../../../shared/api/contracts/client-context/index'),
  'src/shared/api/contracts/data-api/index.ts': () => import('../../../shared/api/contracts/data-api/index'),
  'src/shared/api/contracts/package-manifest/verticalApp.ts': () => import('../../../shared/api/contracts/package-manifest/verticalApp'),
  'src/shared/api/contracts/platform/navigation.ts': () => import('../../../shared/api/contracts/platform/navigation'),
  'src/shared/api/contracts/platform/portalBrand.ts': () => import('../../../shared/api/contracts/platform/portalBrand'),
  'src/shared/api/contracts/platform/types.ts': () => import('../../../shared/api/contracts/platform/types'),
  'src/shared/api/contracts/record-events/index.ts': () => import('../../../shared/api/contracts/record-events/index'),
  'src/shared/api/contracts/server-functions/accessControl.ts': () => import('../../../shared/api/contracts/server-functions/accessControl'),
  'src/shared/api/contracts/users/avatar.ts': () => import('../../../shared/api/contracts/users/avatar'),
  'src/shared/lib/baseInfoCultureTranslations.ts': () => import('../../../shared/lib/baseInfoCultureTranslations'),
  'src/shared/lib/baseInfoGeoPlaceholderTitle.ts': () => import('../../../shared/lib/baseInfoGeoPlaceholderTitle'),
  'src/shared/lib/baseInfoIqTitlesByEnglish.ts': () => import('../../../shared/lib/baseInfoIqTitlesByEnglish'),
  'src/shared/lib/baseInfoSemanticContent.ts': () => import('../../../shared/lib/baseInfoSemanticContent'),
  'src/shared/lib/edgeModelStory.ts': () => import('../../../shared/lib/edgeModelStory'),
  'src/shared/lib/filterMatchLogic.ts': () => import('../../../shared/lib/filterMatchLogic'),
  'src/shared/lib/formatRecordEventValue.ts': () => import('../../../shared/lib/formatRecordEventValue'),
  'src/shared/lib/gridCellLines.ts': () => import('../../../shared/lib/gridCellLines'),
  'src/shared/lib/gridDateFormat.ts': () => import('../../../shared/lib/gridDateFormat'),
  'src/shared/profile/profileDisplayName.ts': () => import('../../../shared/profile/profileDisplayName'),
};

export const PACKAGE_SERVER_HOST_PREFIX = 'appendo-host:';

/**
 * The loader for a specifier as a package wrote it. Bundlers keep or drop the source extension
 * (`…/treeRepository` and `…/treeRepository.ts` both reach the platform), so both name the same module.
 */
export function resolveHostModuleLoader(specifier: string): HostModuleLoader | undefined {
  const exact = PACKAGE_SERVER_HOST_MODULES[specifier];
  if (exact) return exact;
  if (/\.tsx?$/.test(specifier)) return undefined;
  return PACKAGE_SERVER_HOST_MODULES[`${specifier}.ts`] ?? PACKAGE_SERVER_HOST_MODULES[`${specifier}.tsx`];
}

/**
 * Package UI code names platform modules as `appendo-ui-host:@/<path>`. A package's server code may
 * share such files with its UI (formatting, contracts), so on the server the same specifier names
 * the platform source `src/<path>`, and resolves through this list like `appendo-host:src/<path>`.
 */
export const PACKAGE_UI_HOST_PREFIX = 'appendo-ui-host:';

/** The server host path for a UI host specifier (`@/shared/x` → `src/shared/x`), or null. */
export function serverPathForUiHostSpecifier(uiSpecifier: string): string | null {
  return uiSpecifier.startsWith('@/') ? `src/${uiSpecifier.slice(2)}` : null;
}

const collect = (code: string, prefix: string): string[] => {
  const found = new Set<string>();
  const re = new RegExp(`require\\(\\s*(['"])${prefix}([^'"]+)\\1\\s*\\)`, 'g');
  for (let match = re.exec(code); match; match = re.exec(code)) {
    found.add(match[2]);
  }
  return [...found];
};

/** Every `appendo-host:` specifier a bundle requires, in first-seen order. */
export function collectHostSpecifiers(code: string): string[] {
  return collect(code, PACKAGE_SERVER_HOST_PREFIX);
}

/** Every `appendo-ui-host:` specifier a server bundle requires, in first-seen order. */
export function collectUiHostSpecifiers(code: string): string[] {
  return collect(code, PACKAGE_UI_HOST_PREFIX);
}
