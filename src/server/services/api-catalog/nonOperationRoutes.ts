import { normalizeRouteShape } from '../../../shared/api/contracts/api-catalog/routeShape';

/**
 * #321 Phase 2 — routes that are deliberately not operations (specs/api-catalog/phase-2/spec.md).
 * Each one has a reason; EndO never sees them, and the coverage guard counts them as covered.
 * A forbidden surface is not listed here: it is never an operation at all.
 */

export const NON_OPERATION_REASONS = ['plumbing', 'stream', 'binary', 'sample', 'chat-excluded'] as const;
export type NonOperationReason = typeof NON_OPERATION_REASONS[number];

export type NonOperationRoute = {
  /** `*` for every method under a prefix. */
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | '*';
  /** Exact Express path, or a prefix ending in `/*` (whole plumbing module). */
  path: string;
  reason: NonOperationReason;
  note?: string;
};

export const NON_OPERATION_ROUTES: readonly NonOperationRoute[] = [
  // App shell plumbing.
  { method: 'GET', path: '/api/boot', reason: 'plumbing', note: 'Shell boot payload.' },
  { method: 'GET', path: '/api/ready', reason: 'plumbing', note: 'Health check.' },
  { method: 'GET', path: '/api/slots', reason: 'plumbing', note: 'Shell layout slots.' },
  { method: 'GET', path: '/api/release-info', reason: 'plumbing', note: 'Version banner.' },
  { method: 'GET', path: '/api/release-info/changelog', reason: 'plumbing', note: 'Version banner.' },
  { method: '*', path: '/api/client-diagnostics', reason: 'plumbing', note: 'Browser error reports.' },
  { method: 'POST', path: '/api/csp-report', reason: 'plumbing', note: 'Browser reports about the content policy.' },
  { method: 'GET', path: '/api/notifications/unseen-count', reason: 'plumbing', note: 'Bell badge poll.' },
  { method: 'POST', path: '/api/notifications/bell-seen', reason: 'plumbing', note: 'Bell badge reset.' },
  { method: 'GET', path: '/api/documents/:id/content', reason: 'binary', note: 'Download of a document.' },
  { method: 'POST', path: '/api/documents/upload', reason: 'binary', note: 'Upload of a document.' },
  { method: 'GET', path: '/api/users/:id/avatar-xs', reason: 'binary', note: 'Avatar image.' },
  { method: 'GET', path: '/api/personal-inbox/correspondence-vocab', reason: 'plumbing', note: 'Labels for the inbox reply form.' },
  { method: 'POST', path: '/api/work-item-saved-filters', reason: 'plumbing', note: 'Saves the inbox screen\'s own filter state; no fixed shape.' },
  { method: 'PATCH', path: '/api/users/:id/locked', reason: 'plumbing', note: 'Lock switch of the Users grid; chat uses core.users.lock / core.users.unlock.' },

  // Designer demo data.
  { method: '*', path: '/api/sample-mock/*', reason: 'sample', note: 'Mock data for designer previews.' },

  // Streams.
  { method: 'GET', path: '/api/jobs/stream', reason: 'stream', note: 'Live job progress (SSE).' },

  // Files in wave-1 modules.
  { method: '*', path: '/api/workflow-work-items/:workItemId/attachments/*', reason: 'binary', note: 'Work item files.' },
  { method: '*', path: '/api/workflow-work-items/:workItemId/attachments', reason: 'binary', note: 'Work item files.' },
  { method: '*', path: '/api/direct-messages/attachments/*', reason: 'binary', note: 'Message files.' },
  { method: 'POST', path: '/api/direct-messages/attachments', reason: 'binary', note: 'Message files.' },
  { method: 'GET', path: '/api/record-events/export', reason: 'binary', note: 'Signed export file.' },
  { method: 'POST', path: '/api/record-events/export/verify', reason: 'binary', note: 'Checks an uploaded export file.' },

  // #581 wave 4 — platform layout runtime, files and raw cache values.
  { method: 'GET', path: '/api/platform/page-bundle', reason: 'plumbing', note: 'Page loader: code and translations of one page.' },
  { method: 'GET', path: '/api/platform/runtime-config', reason: 'plumbing', note: 'Shell boot: portals, mounts and pages; chat reads them with core.platform.list*.' },
  { method: 'GET', path: '/api/platform/published-shell-layouts/:shellKey', reason: 'plumbing', note: 'Shell renderer: published layout document.' },
  { method: 'GET', path: '/api/platform/published-designer-pages/by-path', reason: 'plumbing', note: 'Page renderer: published designer document.' },
  { method: 'POST', path: '/api/platform/portals/:segment/logo', reason: 'binary', note: 'Portal logo upload.' },
  { method: 'POST', path: '/api/platform/portals/:segment/assistant-icon', reason: 'binary', note: 'Portal assistant (EndO) icon upload.' },
  { method: 'POST', path: '/api/platform/mounts/:id/export/download', reason: 'binary', note: 'Mount export file.' },
  { method: 'POST', path: '/api/platform/web-fonts/upload', reason: 'binary', note: 'Font file upload.' },
  { method: 'GET', path: '/api/pwa/config', reason: 'plumbing', note: 'Installed-app manifest settings, read by the shell.' },
  { method: 'GET', path: '/api/pwa/portal-name/:segment', reason: 'plumbing', note: 'Portal name for the install banner, read before sign-in.' },
  { method: 'GET', path: '/api/pwa/icons/:slot/file', reason: 'binary', note: 'App icon image.' },
  { method: 'POST', path: '/api/pwa/icons/:slot/upload', reason: 'binary', note: 'App icon upload.' },
  { method: 'GET', path: '/api/cache/:key', reason: 'chat-excluded', note: 'Raw cached value: may hold any data, not redacted.' },
  { method: 'POST', path: '/api/workflows/secret-references', reason: 'chat-excluded', note: 'Stores a secret value.' },
  { method: 'PUT', path: '/api/workflows/secret-references/:id', reason: 'chat-excluded', note: 'Stores a secret value.' },

  // #321 phase 5 user connections: credentials and the browser OAuth flow stay out of chat.
  { method: 'GET', path: '/api/api-catalog/connection-families/:id', reason: 'plumbing', note: 'Family editor load; chat lists families with core.apiCatalog.listConnectionFamilies.' },
  { method: '*', path: '/api/api-catalog/connection-families/:id/admin-secret', reason: 'chat-excluded', note: 'OAuth client secret.' },
  { method: 'GET', path: '/api/api-catalog/user/connection-families', reason: 'plumbing', note: 'My connections screen: families the user may connect.' },
  { method: 'GET', path: '/api/api-catalog/user/connections', reason: 'plumbing', note: 'My connections screen: the user\'s own connections.' },
  { method: 'DELETE', path: '/api/api-catalog/user/connections/:id', reason: 'chat-excluded', note: 'Removes the user\'s stored credential.' },
  { method: 'POST', path: '/api/api-catalog/user/connections/api-key', reason: 'chat-excluded', note: 'Stores the user\'s API key.' },
  { method: 'POST', path: '/api/api-catalog/user/oauth/:familyId/start', reason: 'plumbing', note: 'Browser OAuth flow.' },
  { method: 'GET', path: '/api/api-catalog/user/oauth/callback', reason: 'plumbing', note: 'Browser OAuth redirect target (HTML).' },
  { method: 'GET', path: '/api/api-catalog/user/oauth/session/:sessionId', reason: 'plumbing', note: 'Browser OAuth flow status poll.' },
  { method: 'POST', path: '/api/api-catalog/user/proxy/call', reason: 'plumbing', note: 'Outbound proxy used by catalog operations; not an operation itself.' },
  { method: 'POST', path: '/api/api-catalog/draft-description', reason: 'plumbing', note: 'Builder helper: drafts a runtime API chat description in its editor; nothing is saved.' },

  // Real actions that must not run from chat.
  { method: 'POST', path: '/api/record-events/erase', reason: 'chat-excluded', note: 'Erasure of a subject\'s history.' },
  { method: 'POST', path: '/api/settings/messaging/channels', reason: 'chat-excluded', note: 'Stores the channel\'s secrets (API keys, Firebase service account).' },
  { method: 'PUT', path: '/api/settings/messaging/channels/:kind/:key', reason: 'chat-excluded', note: 'Stores the channel\'s secrets (API keys, Firebase service account).' },
  { method: '*', path: '/api/record-events/holds', reason: 'chat-excluded', note: 'Legal holds.' },
  { method: 'DELETE', path: '/api/record-events', reason: 'chat-excluded', note: 'Deletes history.' },
  { method: 'DELETE', path: '/api/logs', reason: 'chat-excluded', note: 'Deletes the log.' },
  { method: '*', path: '/api/logs/config', reason: 'chat-excluded', note: 'Log settings.' },
  { method: 'POST', path: '/api/personal-inbox/items/permanent-delete', reason: 'chat-excluded', note: 'Cannot be undone.' },
  { method: '*', path: '/api/workflow-runtime/definitions/:definitionId/webhook-secret/*', reason: 'chat-excluded', note: 'Webhook secret.' },
  { method: 'POST', path: '/api/workflow-runtime/revisions/:revisionId/start', reason: 'plumbing', note: 'Designer test run of a draft revision; chat starts the published workflow (core.workflowRuns.start).' },
  { method: '*', path: '/api/workflow-runtime/nodes/:nodeInstanceId/force-new-invocation', reason: 'chat-excluded', note: 'Engine recovery tool for operators.' },
  { method: 'POST', path: '/api/jobs', reason: 'chat-excluded', note: 'Queues any server function by id: the reach of the raw executor.' },
  { method: 'POST', path: '/api/scheduler/tasks', reason: 'chat-excluded', note: 'Schedules any server function by id: the reach of the raw executor.' },
  { method: 'PUT', path: '/api/scheduler', reason: 'chat-excluded', note: 'Replaces every scheduled task at once.' },
  { method: '*', path: '/api/agent-tasks/*', reason: 'chat-excluded', note: 'EndO\'s own background tasks.' },
  { method: 'POST', path: '/api/agent-tasks', reason: 'chat-excluded', note: 'EndO\'s own background tasks.' },
  { method: 'GET', path: '/api/record-events/devices', reason: 'chat-excluded', note: 'Device fingerprints of a user.' },
  { method: 'GET', path: '/api/record-events/http-log', reason: 'plumbing', note: 'Link from an event to its log row, for the Timeline.' },
  { method: 'POST', path: '/api/users/:id/change-password', reason: 'chat-excluded', note: 'A password never goes through chat.' },
  { method: 'DELETE', path: '/api/users/:id/second-factor', reason: 'chat-excluded', note: 'Weakens the sign-in of an account; needs a person who signed in moments ago.' },
  { method: '*', path: '/api/users/:id/session-preview', reason: 'chat-excluded', note: 'Session internals.' },
  { method: '*', path: '/api/users/:id/devices', reason: 'chat-excluded', note: 'Device fingerprints.' },
  { method: 'PUT', path: '/api/users/:id', reason: 'chat-excluded', note: 'Replaces the whole profile; a partial call would clear fields.' },
  { method: 'PUT', path: '/api/users/:id/profile', reason: 'chat-excluded', note: 'Replaces the whole profile; a partial call would clear fields.' },

  // Wave 2
  { method: 'GET', path: '/api/feedback/policy', reason: 'plumbing', note: 'Feedback widget boot policy.' },
  { method: 'GET', path: '/api/feedback/access', reason: 'plumbing', note: 'Which feedback screens the user may open.' },
  { method: 'GET', path: '/api/feedback/text-tools/status', reason: 'plumbing', note: 'Whether the ticket editor AI helpers are on.' },
  { method: 'POST', path: '/api/feedback/:id/text-tools/*', reason: 'plumbing', note: 'AI helpers of the ticket editor (translate, work text, triage hint).' },
  { method: 'POST', path: '/api/feedback/mine/:id/mark-read', reason: 'plumbing', note: 'Read cursor, moved when the ticket is opened.' },
  { method: 'POST', path: '/api/feedback/attachments', reason: 'binary', note: 'File upload.' },
  { method: 'GET', path: '/api/feedback/attachments/:id', reason: 'binary', note: 'File download.' },
  { method: 'PUT', path: '/api/profile/me/grid-column-layouts', reason: 'plumbing', note: 'Saved grid column layout.' },
  { method: '*', path: '/api/profile/me/dashboard-layout', reason: 'plumbing', note: 'Saved dashboard layout.' },
  { method: 'GET', path: '/api/settings/attributes/session-context', reason: 'plumbing', note: 'Same list as GET /api/settings/session-context, for the attributes screen.' },
  { method: 'GET', path: '/api/settings', reason: 'chat-excluded', note: 'The whole settings file; may carry secrets.' },
  { method: 'GET', path: '/api/settings/security', reason: 'chat-excluded', note: 'Shows the start of the token secrets.' },
  { method: 'GET', path: '/api/settings/export/platform', reason: 'chat-excluded', note: 'Exports every platform blob; may carry secrets.' },
  { method: 'POST', path: '/api/data-api/definitions/:id/try', reason: 'chat-excluded', note: 'Runs the API as any test user, admins included: impersonation.' },
  { method: 'POST', path: '/api/retention/run', reason: 'chat-excluded', note: 'Archives and removes old logs and history.' },

  // Wave 3a — private-vertical (specs/api-catalog/phase-2/wave-3-private-vertical.md). Staff "log in as member" is forbidden by pattern.

  // private-vertical-product-exclude:start
  // Wave 3b — optional-product (specs/api-catalog/phase-2/wave-3-optional-product.md).
  // private-vertical-product-exclude:end

  // #31 Phase 2 — the last undescribed platform routes (group A).
  { method: 'GET', path: '/api/component-designer/preview/staging/:token', reason: 'plumbing', note: 'Preview renderer: loads the document behind a staging preview token; chat makes the link with core.components.createStagingPreview.' },
  { method: 'POST', path: '/api/component-designer/connectors', reason: 'chat-excluded', note: 'Connector form: the body may carry an auth token for the external API.' },
  { method: 'PUT', path: '/api/component-designer/connectors/:id', reason: 'chat-excluded', note: 'Connector form: the body may carry an auth token for the external API.' },
  { method: 'POST', path: '/api/component-designer/connectors/:id/query', reason: 'plumbing', note: 'Designer binding preview with an editor-built GraphQL query and response mapping; chat reads with core.components.queryConnector.' },
  { method: 'POST', path: '/api/component-designer/connectors/:id/upload-file', reason: 'binary', note: 'Static-file connector upload.' },
  { method: 'POST', path: '/api/component-designer/export', reason: 'binary', note: 'Designer grid data export file.' },
  { method: 'POST', path: '/api/component-designer/import-tabular', reason: 'binary', note: 'CSV / Excel / JSON file upload parsed for the designer.' },
  { method: 'POST', path: '/api/component-designer/preview/runtime', reason: 'chat-excluded', note: 'Runs editor-supplied data binding definitions (server calls) for a live preview.' },
  { method: 'POST', path: '/api/component-designer/validate', reason: 'plumbing', note: 'Editor check of a whole designer document sent in the body.' },
  { method: 'POST', path: '/api/component-designer/sync/code-to-canvas', reason: 'plumbing', note: 'Editor conversion of JSON / TSX code into a designer document.' },
  { method: 'POST', path: '/api/component-usage/hit', reason: 'plumbing', note: 'Usage counter the shell posts when a component is opened.' },
  { method: 'GET', path: '/api/dashboard-canvas/pages/:pageId/config', reason: 'plumbing', note: 'Dashboard renderer: data domain, filters and tabs of a page.' },
  { method: 'GET', path: '/api/dashboard-canvas/pages/:pageId/personalization', reason: 'plumbing', note: 'Dashboard renderer: the viewer\'s saved layout.' },
  { method: 'PUT', path: '/api/dashboard-canvas/pages/:pageId/personalization', reason: 'chat-excluded', note: 'Whole-document save of the viewer\'s layout and widgets; a partial call would wipe it.' },
  { method: 'POST', path: '/api/dashboard-canvas/pages/:pageId/pivots', reason: 'plumbing', note: 'Dashboard renderer: batch widget data with editor-built pivot specs.' },
  { method: 'POST', path: '/api/dashboard-canvas/pages/:pageId/pivot', reason: 'plumbing', note: 'Dashboard renderer: one widget\'s data with an editor-built pivot spec.' },
  { method: 'POST', path: '/api/dashboard-canvas/pivot', reason: 'plumbing', note: 'Dashboard renderer: one widget\'s data with an editor-built pivot spec.' },
  { method: 'GET', path: '/api/dashboard-canvas/comments', reason: 'plumbing', note: 'Widget comment thread of the dashboard screen, keyed by a widget node id only the screen knows.' },
  { method: 'POST', path: '/api/dashboard-canvas/comments', reason: 'plumbing', note: 'Widget comment thread of the dashboard screen, keyed by a widget node id only the screen knows.' },
  { method: 'POST', path: '/api/dashboard-canvas/pages/:pageId/export', reason: 'binary', note: 'Dashboard PDF / PNG export.' },
  { method: 'POST', path: '/api/dashboard-canvas/pages/:pageId/snapshots', reason: 'plumbing', note: 'Freezes the widget results the dashboard screen already fetched (sent in the body).' },
  { method: 'POST', path: '/api/dashboard-canvas/explain', reason: 'plumbing', note: 'Chart caption from a pivot result the screen already fetched.' },
  { method: 'POST', path: '/api/dashboard-canvas/draft-widget', reason: 'plumbing', note: 'Dashboard editor: AI draft of a widget for the builder to place; nothing is saved.' },
  { method: 'POST', path: '/api/idea-foundry', reason: 'chat-excluded', note: 'Idea wizard: needs AI model picks from the AI settings surface, which chat cannot reach.' },
  { method: 'GET', path: '/api/idea-foundry/:id', reason: 'plumbing', note: 'The list already returns every field.' },
  { method: 'PUT', path: '/api/idea-foundry/:id', reason: 'chat-excluded', note: 'Idea wizard.' },
  { method: 'PATCH', path: '/api/idea-foundry/:id', reason: 'chat-excluded', note: 'Idea wizard.' },
  { method: 'GET', path: '/api/access-assistant/eligibility', reason: 'plumbing', note: 'Studio tools menu: whether the current page has an access map; chat reads it in core.accessAssistant.getContext.' },

  // #31 Phase 2 — the last undescribed platform routes (group B).
  { method: 'GET', path: '/api/data-api/explorer/catalog', reason: 'plumbing', note: 'Table and view names for the model import picker; chat uses core.dataSources.catalog.' },
  { method: 'GET', path: '/api/data-api/resolve-edge-model', reason: 'plumbing', note: 'Maps a list endpoint to its data model for the portal list runtime.' },
  { method: 'GET', path: '/api/data-api/models/:id/query-surfaces/runtime', reason: 'plumbing', note: 'Filter and preset manifest the portal list screen loads for the signed-in user.' },
  { method: 'GET', path: '/api/data-api/models/:id/studio-meta', reason: 'plumbing', note: 'Data Studio editor state for a model (column widgets, tags, history).' },
  { method: 'PUT', path: '/api/data-api/models/:id/studio-meta', reason: 'chat-excluded', note: 'Whole Data Studio editor document; a partial call replaces column and relation metadata.' },
  { method: 'PATCH', path: '/api/data-api/models/:id/studio-meta', reason: 'chat-excluded', note: 'Same whole-document save as the PUT; given arrays replace the stored ones.' },
  { method: 'PUT', path: '/api/data-api/models/:id/query-surface-binding', reason: 'chat-excluded', note: 'Whole filter-access document saved from its editor; a partial call wipes the other grants. Chat reads it with core.dataModels.filterAccess.' },
  { method: 'POST', path: '/api/data-api/models/:id/datasheet/query', reason: 'chat-excluded', note: 'Runs a SQL SELECT / WHERE sentence on the table: raw SQL. Chat uses core.dataModels.rows.' },
  { method: 'POST', path: '/api/data-api/models/:id/datasheet/row', reason: 'chat-excluded', note: 'Datasheet grid cell save: writes straight to the table as admin, outside any Data API rules.' },
  { method: 'POST', path: '/api/data-api/models/:id/datasheet/row/delete', reason: 'chat-excluded', note: 'Datasheet grid row delete: deletes straight from the table as admin, outside any Data API rules.' },
  { method: 'POST', path: '/api/data-api/definitions/:id/export', reason: 'plumbing', note: 'Builds server-function code for the editor\'s export dialog; saves nothing.' },
  { method: 'POST', path: '/api/data-export', reason: 'binary', note: 'Designer data export file download (CSV, Excel and similar).' },
  { method: 'POST', path: '/api/data-sources', reason: 'chat-excluded', note: 'Body carries the database password.' },
  { method: 'POST', path: '/api/data-sources/test-draft', reason: 'chat-excluded', note: 'Tests an unsaved connection; body carries the database password. Chat uses core.dataSources.test.' },
  { method: 'PUT', path: '/api/data-sources/:id/read-only-access', reason: 'chat-excluded', note: 'Body carries the password of the read-only login the assistant queries with.' },
  { method: 'DELETE', path: '/api/data-sources/:id/read-only-access', reason: 'chat-excluded', note: 'Removes the assistant\'s own database access; admins change it in Data Sources. Chat can check it with core.dataSources.testReadOnlyAccess.' },
  { method: 'POST', path: '/api/data-sources/query/execute', reason: 'chat-excluded', note: 'Runs any SQL on a data source: raw SQL.' },
  { method: 'POST', path: '/api/data-sources/objects', reason: 'chat-excluded', note: 'Creates a table, view, procedure or function: DDL.' },
  { method: 'PUT', path: '/api/data-sources/objects/definition', reason: 'chat-excluded', note: 'Replaces the SQL source of a view, procedure or function: DDL.' },
  { method: 'DELETE', path: '/api/data-sources/objects', reason: 'chat-excluded', note: 'Drops a database object: DDL. Chat can show the impact with core.dataSources.objectImpact.' },
  { method: 'POST', path: '/api/data-sources/objects/truncate', reason: 'chat-excluded', note: 'Empties a table: truncate.' },
  { method: 'POST', path: '/api/data-sources/foreign-keys', reason: 'chat-excluded', note: 'Adds a foreign-key constraint: DDL.' },
  { method: 'DELETE', path: '/api/data-sources/foreign-keys', reason: 'chat-excluded', note: 'Drops a foreign-key constraint: DDL.' },
  { method: 'POST', path: '/api/http-connections', reason: 'chat-excluded', note: 'Body carries the connection secret (API key, token or password).' },
  { method: 'POST', path: '/api/http-connections/parse-spec', reason: 'plumbing', note: 'Parses an OpenAPI spec for the connection editor; saves nothing.' },

  // #31 Phase 2 — the last undescribed platform routes (group C).
  { method: 'POST', path: '/api/functions', reason: 'chat-excluded', note: 'Creates a server function from code: a new live route running arbitrary code.' },
  { method: 'PUT', path: '/api/functions/package/:id([^/]+)', reason: 'chat-excluded', note: 'Replaces the handler code of an installed package API: running arbitrary code.' },
  { method: 'GET', path: '/api/core/server-functions/catalog/unused', reason: 'plumbing', note: 'Same list as GET /api/functions/catalog/unused, for the server function console; chat uses core.serverFunctions.listUnused.' },
  { method: 'GET', path: '/api/docs', reason: 'plumbing', note: 'Swagger UI page (HTML).' },
  { method: 'GET', path: '/api/docs/routes/:functionId([^/]+)', reason: 'plumbing', note: 'Swagger UI page of one function (HTML).' },
  { method: 'GET', path: '/api/docs/openapi.json', reason: 'plumbing', note: 'Whole OpenAPI document loaded by Swagger UI; chat lists routes with core.apiDocs.listRoutes.' },
  { method: 'GET', path: '/api/docs/routes/:functionId([^/]+)/openapi.json', reason: 'plumbing', note: 'OpenAPI document of one function, loaded by Swagger UI.' },
  { method: 'GET', path: '/api/mcp', reason: 'stream', note: 'Inbound MCP protocol stream for external MCP clients (API-key auth, SSE).' },
  { method: 'POST', path: '/api/mcp', reason: 'plumbing', note: 'Inbound MCP protocol endpoint for external MCP clients (API-key auth).' },
  { method: 'DELETE', path: '/api/mcp', reason: 'plumbing', note: 'Ends an inbound MCP protocol session.' },
  { method: 'GET', path: '/api/dev-session', reason: 'plumbing', note: 'Dev-only banner: repo, branch and port; not mounted in production.' },

  // #31 Phase 2 — the last undescribed platform routes (group D).
  { method: 'PUT', path: '/api/settings/security', reason: 'chat-excluded', note: 'Body carries the token signing secrets.' },
  { method: 'POST', path: '/api/settings', reason: 'chat-excluded', note: 'Writes the whole settings file; may carry secrets.' },
  { method: 'POST', path: '/api/settings/import/platform', reason: 'chat-excluded', note: 'Imports every platform blob from an export; may carry secrets.' },
  { method: 'GET', path: '/api/settings/transfer/catalog', reason: 'plumbing', note: 'Fixed section list for the settings transfer dialog.' },
  { method: 'POST', path: '/api/settings/transfer/export', reason: 'chat-excluded', note: 'Exports settings sections as a bundle; may carry the token secrets.' },
  { method: 'POST', path: '/api/settings/transfer/import', reason: 'chat-excluded', note: 'Imports a whole settings bundle; may carry secrets.' },
  { method: 'PUT', path: '/api/settings/attributes/session-context', reason: 'plumbing', note: 'Same save as PUT /api/settings/session-context, for the attributes screen; chat uses core.settings.setSessionContextEntry.' },
  { method: 'PUT', path: '/api/cache/settings', reason: 'chat-excluded', note: 'Body carries the Redis password.' },
  { method: 'POST', path: '/api/cache/settings/test', reason: 'chat-excluded', note: 'Body carries the Redis password.' },
  { method: 'PUT', path: '/api/profile', reason: 'chat-excluded', note: 'Replaces the whole profile; a partial call would clear fields. Chat uses core.profile.setField.' },
  { method: 'PUT', path: '/api/profile/me', reason: 'chat-excluded', note: 'Replaces the whole account and profile; a partial call would clear fields. Chat uses core.profile.setField.' },
  { method: 'PUT', path: '/api/record-policy/policies', reason: 'chat-excluded', note: 'Saves a whole rule document written in the record policy editor.' },
  { method: 'PUT', path: '/api/record-policy/bindings', reason: 'chat-excluded', note: 'Saves a whole binding document written in the record policy editor.' },
  { method: 'GET', path: '/api/eua/status', reason: 'plumbing', note: 'Form fields read which AI helpers are on; chat uses core.eua.settings.' },
  { method: 'POST', path: '/api/eua/field-assist/transform', reason: 'plumbing', note: 'In-form AI helper bound to a field; the chat assistant rewrites text itself.' },
  { method: 'POST', path: '/api/eua/field-assist/autocomplete', reason: 'plumbing', note: 'In-form ghost-text helper bound to a field.' },
  { method: 'POST', path: '/api/eua/field-assist/context-suggest', reason: 'plumbing', note: 'In-form suggestion helper bound to a field.' },
  { method: 'POST', path: '/api/eua/field-assist/extract-fields', reason: 'plumbing', note: 'In-form helper that maps text onto the open form\'s fields.' },
  { method: 'POST', path: '/api/eua/field-assist/fill-from-text', reason: 'plumbing', note: 'In-form helper that fills the open form from text.' },
  { method: 'POST', path: '/api/eua/field-assist/semantic-validate', reason: 'plumbing', note: 'In-form AI validation of one field value.' },
  { method: 'POST', path: '/api/eua/field-assist/ocr-image', reason: 'binary', note: 'Reads text from an image sent as a data URL.' },
  { method: 'POST', path: '/api/eua/field-assist/alt-text', reason: 'binary', note: 'Writes alt text for an image sent as a data URL.' },
  { method: 'POST', path: '/api/package/export/functions/preview', reason: 'plumbing', note: 'Preview step of the function package export dialog; packaging stays in Studio.' },
  { method: 'POST', path: '/api/package/export/functions', reason: 'binary', note: 'Function package ZIP download.' },
  { method: 'POST', path: '/api/package/import/preview', reason: 'binary', note: 'Previews an uploaded package ZIP.' },
  { method: 'POST', path: '/api/package/bundle/download-plan', reason: 'plumbing', note: 'File plan for the package bundle download dialog.' },

  // #31 Phase 2 — the last undescribed platform routes (group E).
  { method: 'GET', path: '/api/workflows/dynamic-options/:source', reason: 'plumbing', note: 'Option lists for workflow designer property editors.' },
  { method: 'GET', path: '/api/workflows/edge-apis/:apiKey/record-fields', reason: 'plumbing', note: 'Field list for the workflow designer record-fields editor.' },
  { method: 'PUT', path: '/api/workflows/definitions/:definitionId/designer-view', reason: 'plumbing', note: 'Workflow designer canvas state (positions, viewport, comments).' },
  { method: 'POST', path: '/api/workflows/reference-catalog/compile', reason: 'plumbing', note: 'Expression picker of the workflow designer.' },
  { method: 'POST', path: '/api/workflows/execute/run', reason: 'plumbing', note: 'Designer test run with fixture data; chat starts real runs with core.workflowRuns.start.' },
  { method: 'POST', path: '/api/workflows/simulation/run', reason: 'plumbing', note: 'Designer simulation with fixture data; chat starts real runs with core.workflowRuns.start.' },
  { method: 'POST', path: '/api/workflows/definitions/:definitionId/export', reason: 'binary', note: 'Workflow bundle the designer saves as a file.' },
  { method: 'POST', path: '/api/workflows/import', reason: 'binary', note: 'Imports a workflow bundle file; can overwrite an existing workflow.' },
  { method: 'POST', path: '/api/workflow-hooks/:token', reason: 'chat-excluded', note: 'Public webhook ingress; the URL token is a secret credential.' },
  { method: 'POST', path: '/api/ai/my-grants', reason: 'chat-excluded', note: 'Only the user, on the proposal card, lets the assistant work without them.' },
  { method: 'POST', path: '/api/ai/my-grants/requests/:id/allow', reason: 'chat-excluded', note: 'Only the user lets a workflow use the assistant in their name.' },
  { method: 'POST', path: '/api/ai/my-grants/requests/:id/refuse', reason: 'chat-excluded', note: 'Only the user answers a workflow that asks for their permission.' },
  { method: 'POST', path: '/api/ai/my-mcp-clients', reason: 'chat-excluded', note: 'Only a person makes a key for an outside program; the answer holds the secret.' },
  { method: 'PUT', path: '/api/platform/experience/manifest', reason: 'chat-excluded', note: 'Replaces and recompiles every portal at once; a partial document would remove portals and pages.' },
  { method: 'PUT', path: '/api/platform/portals/:segment', reason: 'chat-excluded', note: 'Whole-portal save from the portal editor, pages included; a partial call would remove pages.' },
  { method: 'PUT', path: '/api/platform/navigations/:id', reason: 'chat-excluded', note: 'Whole menu tree save from the navigation editor; a partial call would remove items.' },
  { method: 'POST', path: '/api/platform/shells', reason: 'chat-excluded', note: 'Needs a shell loader entry that only the shell designer or a package install produces.' },
  { method: 'POST', path: '/api/platform/mounts/:id/export/discover', reason: 'plumbing', note: 'Step of the mount package-export wizard that ends in a file download.' },
  { method: 'POST', path: '/api/platform/mounts/:id/export/preview', reason: 'plumbing', note: 'Step of the mount package-export wizard that ends in a file download.' },
];

const isPrefix = (entry: NonOperationRoute): boolean => entry.path.endsWith('/*');

const shapeOf = (path: string): string => normalizeRouteShape(path);

/** The entry that marks this route, if any. */
export const findNonOperationRoute = (method: string, path: string): NonOperationRoute | undefined => {
  const verb = method.toUpperCase();
  const shape = shapeOf(path);
  return NON_OPERATION_ROUTES.find((entry) => {
    if (entry.method !== '*' && entry.method !== verb) return false;
    if (isPrefix(entry)) {
      const prefix = shapeOf(entry.path.slice(0, -2));
      return shape.startsWith(`${prefix}/`);
    }
    return shapeOf(entry.path) === shape;
  });
};

export const isNonOperationRoute = (method: string, path: string): boolean => Boolean(findNonOperationRoute(method, path));
