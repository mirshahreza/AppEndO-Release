/** Stable client-only keys for remembering list filters and pagination settings. */
export const APP_LIST_PREFERENCE_KEYS = {
  users: 'users',
  roles: 'roles',
  logs: 'logs',
  recordEvents: 'record-events',
  recordEventHistory: 'record-event-history',
  cache: 'cache',
  jobs: 'jobs',
  scheduledTasks: 'scheduled-tasks',
  chatHistory: 'chat-history',
  inAppNotifications: 'in-app-notifications',
  myFeedback: 'my-feedback',
  feedbackInbox: 'feedback-inbox',
  serverFunctions: 'server-functions',
  workflows: 'workflows',
  packages: 'packages',
  libraries: 'libraries',
  platformNavigations: 'platform-navigations',
  settingsAttributes: 'settings-attributes',
  cultureTranslations: 'culture-translations',
  dataStudio: 'data-studio',
  ideaFoundry: 'idea-foundry',
  dbEnrichmentQuestions: 'db-enrichment.questions',
  webFonts: 'web-fonts',
  aiModels: 'ai-models',
  platformPortals: 'platform-portals',
  baseInfo: 'base-info',
  geographicDivisionsTree: 'geographic-divisions.tree',
  baseInfoTree: 'base-info.tree',
  myApis: 'my-apis',
  mcpServers: 'mcp-servers',
  baseComponentsGrid: 'base-components.grid',
  verticalOrgMembershipTransfer: 'vertical-org-membership-transfer-v2',
  verticalGeoResponsibilityRemovalRequests: 'vertical-geo-responsibility-removal-requests',
  verticalGeoResponsibilityAssignmentRequests: 'vertical-geo-responsibility-assignment-requests',
  verticalGeoResponsibilityNodes: 'vertical-geo-responsibility-nodes',
  verticalActivitiesAdmin: 'vertical-activities-admin',
  verticalActivitiesAdminCentral: 'vertical-activities-admin-central',
  verticalCoursesAdmin: 'vertical-courses-admin',
  verticalMeetingsManagement: 'vertical-meetings-management-v3',
  verticalCoursesParticipants: 'vertical-courses-participants',
  verticalTarghinAdmin: 'vertical-targhin-requests-admin-v6',
  verticalMembersTarghin: 'vertical-members-targhin-v4',
  verticalMemberDossierSimilarMembers: 'vertical-member-dossier-similar-members',
  // private-vertical-product-exclude:start
  // appendo-package:optional-product:start
  optionalProductObjectsList: 'optional-product-objects-list-v1',
  // appendo-package:optional-product:end
  // private-vertical-product-exclude:end
} as const;

export type AppListPreferenceKey =
  typeof APP_LIST_PREFERENCE_KEYS[keyof typeof APP_LIST_PREFERENCE_KEYS];
