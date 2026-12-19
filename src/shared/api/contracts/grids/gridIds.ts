/** Stable identifiers for per-user grid column layout persistence. */
export const APP_GRID_IDS = {
  users: 'users',
  roles: 'roles',
  plugins: 'plugins',
  dataSources: 'data-sources',
  dbEnrichmentQuestions: 'db-enrichment.questions',
  logs: 'logs',
  recordEvents: 'record-events',
  recordEventHistory: 'record-event-history',
  cache: 'cache',
  settingsAttributes: 'settings-attributes',
  platformNavigations: 'platform-navigations',
} as const;

type AppGridId = typeof APP_GRID_IDS[keyof typeof APP_GRID_IDS];
