/**
 * Platform modules a trusted package server module may import as `appendo-host:<path>`.
 *
 * The key is the path the package writes after `appendo-host:`. Each loader is a static `import()`
 * so the production server bundle keeps the module. A specifier that is not listed here fails the
 * load: a package needs a new entry before it can use another platform module.
 */
type HostModuleLoader = () => Promise<Record<string, unknown>>;

export const PACKAGE_SERVER_HOST_MODULES: Readonly<Record<string, HostModuleLoader>> = {
  'src/core/ai/AiManager.ts': () => import('../../../core/ai/AiManager'),
  'src/core/logging/Logger.ts': () => import('../../../core/logging/Logger'),
  'src/server/db/controlPlaneDatabase.ts': () => import('../../db/controlPlaneDatabase'),
  'src/server/db/controlPlaneDbValues.ts': () => import('../../db/controlPlaneDbValues'),
  'src/server/db/controlPlaneRawSql.ts': () => import('../../db/controlPlaneRawSql'),
  'src/server/db/controlPlaneSequelize.ts': () => import('../../db/controlPlaneSequelize'),
  'src/server/db/controlPlaneTableModel.ts': () => import('../../db/controlPlaneTableModel'),
  'src/server/errors/HttpError.ts': () => import('../../errors/HttpError'),
  'src/server/middleware/auth.middleware.ts': () => import('../../middleware/auth.middleware'),
  'src/server/middleware/builtInFunctionAccess.middleware.ts': () => import('../../middleware/builtInFunctionAccess.middleware'),
  'src/server/services/ai/fieldAssistModelResolver.ts': () => import('../ai/fieldAssistModelResolver'),
  'src/server/services/data-api/edgeModelStudioMetaStore.ts': () => import('../data-api/edgeModelStudioMetaStore'),
  'src/server/services/data-sources.service.ts': () => import('../data-sources.service'),
  'src/server/services/messaging/sendSms.ts': () => import('../messaging/sendSms'),
  'src/server/services/notifications/notificationDispatch.ts': () => import('../notifications/notificationDispatch'),
  'src/server/services/package-runtime/packageSessionContext.service.ts': () => import('./packageSessionContext.service'),
  'src/server/utils/asyncHandler.ts': () => import('../../utils/asyncHandler'),
  'src/server/utils/dataSourceSchemaIntrospection.ts': () => import('../../utils/dataSourceSchemaIntrospection'),
  'src/server/utils/requestContext.ts': () => import('../../utils/requestContext'),
  'src/server/utils/sqlSchemaSemantics.ts': () => import('../../utils/sqlSchemaSemantics'),
  'src/shared/lib/edgeModelStory.ts': () => import('../../../shared/lib/edgeModelStory'),
};

export const PACKAGE_SERVER_HOST_PREFIX = 'appendo-host:';

/** Every `appendo-host:` specifier a bundle requires, in first-seen order. */
export function collectHostSpecifiers(code: string): string[] {
  const found = new Set<string>();
  const re = /require\(\s*(['"])appendo-host:([^'"]+)\1\s*\)/g;
  for (let match = re.exec(code); match; match = re.exec(code)) {
    found.add(match[2]);
  }
  return [...found];
}
