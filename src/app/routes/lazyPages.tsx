import type { ComponentType } from 'react';
import { lazyComponent } from '../../components/lazyComponent';
import { loadEnglishCatalog } from '../../core/culture/englishCatalog';

const lazyNamed = <T extends ComponentType<unknown>>(
  loader: () => Promise<Record<string, T>>,
  exportName: string,
) => lazyComponent(async () => {
  const module = await loader();
  const component = module[exportName];
  if (!component) {
    throw new Error(`Lazy route export "${exportName}" was not found.`);
  }
  return component;
});

export const ServerFunctionsPage = lazyNamed(
  () => import('../../features/server-functions/ServerFunctionsPage'),
  'ServerFunctionsPage',
);

export const ComponentDesignerPage = lazyNamed(
  () => import('../../features/component-designer/ComponentDesignerPage'),
  'ComponentDesignerPage',
);

export const ComponentDesignerOutlinePreviewPage = lazyNamed(
  () => import('../../features/component-designer/ComponentDesignerOutlinePreviewPage'),
  'ComponentDesignerOutlinePreview',
);

export const LogsPage = lazyNamed(
  () => import('../../features/logs/LogsPage'),
  'LogsPage',
);

export const ClientDiagnosticsPage = lazyNamed(
  () => import('../../features/client-diagnostics/ClientDiagnosticsPage'),
  'ClientDiagnosticsPage',
);

export const RecordEventsPage = lazyNamed(
  () => import('../../features/record-events/RecordEventsPage'),
  'RecordEventsPage',
);

export const PlatformPortalsPage = lazyNamed(
  () => import('../../widgets/portal-navigations/PlatformPortalsPage'),
  'PlatformPortalsPage',
);

export const PlatformNavigationsPage = lazyNamed(
  () => import('../../features/platform-navigations/PlatformNavigationsPage'),
  'PlatformNavigationsPage',
);

export const PackageManagerPage = lazyNamed(
  () => import('../../features/packages/PackageManagerPage'),
  'PackageManagerPage',
);

export const PackageMarketPage = lazyNamed(
  () => import('../../features/packages/PackageMarketPage'),
  'PackageMarketPage',
);

export const LibrariesPage = lazyNamed(
  () => import('../../features/libraries/LibrariesPage'),
  'LibrariesPage',
);

export const RolesPage = lazyNamed(
  () => import('../../features/roles/RolesPage'),
  'RolesPage',
);

export const DataSourcesPage = lazyNamed(
  () => import('../../features/data-sources/DataSourcesPage'),
  'DataSourcesPage',
);

export const DataStudioPage = lazyNamed(
  () => import('../../widgets/data-studio/DataStudioPage'),
  'DataStudioPage',
);

export const DbEnrichmentPage = lazyNamed(
  () => import('../../features/db-enrichment/DbEnrichmentPage'),
  'DbEnrichmentPage',
);

export const SqlConsolePage = lazyNamed(
  () => import('../../features/sql-console/SqlConsolePage'),
  'SqlConsolePage',
);


export const DashboardSnapshotPage = lazyNamed(
  () => import('../../features/dashboard-canvas/DashboardSnapshotPage'),
  'DashboardSnapshotPage',
);

export const IdeaFoundryPage = lazyNamed(
  () => import('../../features/idea-foundry/IdeaFoundryPage'),
  'IdeaFoundryPage',
);


export const CachePage = lazyNamed(
  () => import('../../features/cache'),
  'CachePage',
);

export const ScheduledTasksPage = lazyNamed(
  () => import('../../features/scheduled-tasks/ScheduledTasksPage'),
  'ScheduledTasksPage',
);

export const JobsPage = lazyNamed(
  () => import('../../widgets/background-tasks/BackgroundTasksPage'),
  'BackgroundTasksPage',
);

export const WorkflowsPage = lazyNamed(
  () => import('../../features/workflows/WorkflowsPage'),
  'WorkflowsPage',
);

export const MyInboxPage = lazyNamed(
  () => import('./MyInboxPage'),
  'MyInboxPage',
);

export const FileManagerPage = lazyNamed(
  () => import('../../features/file-manager/FileManagerPage'),
  'FileManagerPage',
);

export const BaseComponentsPage = lazyNamed(
  () => import('../../features/base-components/BaseComponentsPage'),
  'BaseComponentsPage',
);

export const AppearancePage = lazyNamed(
  () => import('../../features/appearance/AppearancePage'),
  'AppearancePage',
);

export const DevReferencePage = lazyNamed(
  () => import('../../features/dev-reference/DevReferencePage'),
  'DevReferencePage',
);

export const DashboardPage = lazyNamed(
  () => import('../../features/dashboard/DashboardPage'),
  'Dashboard',
);

export const UsersPage = lazyNamed(
  () => import('../../widgets/users/UsersPage'),
  'Users',
);

export const SettingsPage = lazyNamed(
  () => import('../../features/settings/SettingsPage'),
  'Settings',
);

export const PlatformTransferPage = lazyNamed(
  () => import('../../features/platform-transfer/PlatformTransferPage'),
  'PlatformTransferPage',
);

export const BaseInfoPage = lazyNamed(
  () => import('../../features/base-info/BaseInfoPage'),
  'BaseInfo',
);

export const OrganizationChartPage = lazyNamed(
  () => import('../../features/org-geo/OrganizationChartPage'),
  'OrganizationChartPage',
);

export const GeographicDivisionsPage = lazyNamed(
  () => import('../../features/org-geo/GeographicDivisionsPage'),
  'GeographicDivisionsPage',
);

export const ChatHistoryPage = lazyNamed(
  () => import('../../features/chat-history/ChatHistoryPage'),
  'ChatHistory',
);

export const InAppNotificationsPage = lazyNamed(
  () => import('../../features/in-app-notifications/InAppNotificationsPage'),
  'InAppNotifications',
);

const loadLoginPage = () => import('../../pages/Login');

export const LoginPage = lazyNamed(loadLoginPage, 'Login');

// Opening the sign-in address directly: fetch its chunk together with the boot requests, not after them.
if (typeof window !== 'undefined' && /\/login\/?$/.test(window.location.pathname)) {
  void loadLoginPage().catch(() => undefined);
  void loadEnglishCatalog().catch(() => undefined);
}

export const ForcedPasswordChangePage = lazyNamed(
  () => import('../../features/auth/ForcedPasswordChangePage'),
  'ForcedPasswordChangePage',
);

export const RegisterPage = lazyNamed(
  () => import('../../pages/Register'),
  'Register',
);

export const ForgotPasswordPage = lazyNamed(
  () => import('../../pages/ForgotPassword'),
  'ForgotPassword',
);

export const ResetPasswordPage = lazyNamed(
  () => import('../../pages/ResetPassword'),
  'ResetPassword',
);

export const VerifyEmailPage = lazyNamed(
  () => import('../../pages/VerifyEmail'),
  'VerifyEmail',
);

export const InstallPage = lazyNamed(
  () => import('../../pages/Install'),
  'Install',
);

export const MyApisPage = lazyNamed(
  () => import('../../features/my-apis/MyApisPage'),
  'MyApis',
);

export const FeedbackInboxPage = lazyNamed(
  () => import('../../features/feedback/FeedbackInboxPage'),
  'FeedbackInboxPage',
);

export const PageCommentsHubPage = lazyNamed(
  () => import('../../features/feedback/PageCommentsHubPage'),
  'PageCommentsHubPage',
);

export const MyFeedbackPage = lazyNamed(
  () => import('../../features/feedback/MyFeedbackPage'),
  'MyFeedbackPage',
);

