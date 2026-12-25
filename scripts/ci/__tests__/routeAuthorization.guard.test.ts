/**
 * #327 A5 — every internal route has an authorization decision that a reader can see: a role guard in
 * the code, or an entry below that says why any signed-in user may call it and which function limits
 * what they get. A new route without either fails here, and so does an entry that is no longer needed.
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import express from 'express';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { BASE_ROLES } from '../../../src/shared/api/contracts/roles/constants';
import { isNeverDelegatedRoute } from '../../../src/server/middleware/neverDelegatedRoutes';
import { collectApiRoutes, type InventoryRoute } from '../apiInventory';

type Reason =
  /** Reads or changes only rows of the caller; another user's id answers "not found" or "forbidden". */
  | 'owner-scoped'
  /** The caller's own account and settings. */
  | 'own-profile'
  /** Only people on the item: assignee, candidate, participant, submitter, or a role the item names. */
  | 'participant-scoped'
  /** The answer holds only what the access lists of the pages, functions or models give the caller. */
  | 'filtered-by-access'
  /** Lists and settings every screen needs, without personal data. */
  | 'shared-vocabulary'
  /** Works on the request body only and stores nothing about others. */
  | 'stateless'
  /** The id is a random secret; whoever has the link may read. */
  | 'capability-link'
  /** No decision yet that we would defend. Fix the route, then delete the entry. */
  | 'known-gap';

type Entry = {
  reason: Reason;
  /** `file#name` of the function that limits the caller. Not needed where there is nothing to limit. */
  check?: string;
  note?: string;
  routes: readonly string[];
};

const S = 'src/server';
const authenticatedByDesign: readonly Entry[] = [
  { reason: 'owner-scoped', check: `${S}/services/jobs/jobs.service.ts#cancelOwnAgentTask`, routes: ['POST /api/agent-tasks', 'POST /api/agent-tasks/:id/cancel'] },
  {
    reason: 'owner-scoped',
    check: `${S}/controllers/ai.controller.ts#readAgentRunOwnedBy`,
    note: 'chat-latency stores a number for the caller\'s own turn.',
    routes: ['POST /api/ai/agent/approval', 'POST /api/ai/agent/chat-latency', 'POST /api/ai/agent/run', 'GET /api/ai/agent/runs/:runId/stream', 'POST /api/ai/agent/stop'],
  },
  {
    reason: 'owner-scoped',
    check: `${S}/controllers/ai.controller.ts#toActorContext`,
    routes: ['POST /api/ai/chat', 'POST /api/ai/chat/stream', 'GET /api/ai/chats', 'POST /api/ai/chats', 'GET /api/ai/chats/:id', 'PUT /api/ai/chats/:id'],
  },
  {
    reason: 'owner-scoped',
    check: `${S}/routes/my-chats.routes.ts#callerId`,
    routes: ['DELETE /api/ai/chats', 'DELETE /api/ai/chats/:id', 'GET /api/ai/chats/:id/export', 'GET /api/ai/chats/export'],
  },
  { reason: 'owner-scoped', check: `${S}/controllers/aiChatFiles.controller.ts#findStoredFileForUser`, routes: ['POST /api/ai/files', 'GET /api/ai/files/:fileId'] },
  { reason: 'own-profile', check: `${S}/controllers/ai.controller.ts#getMcpAccessMe`, routes: ['GET /api/ai/mcp-access/me'] },
  { reason: 'shared-vocabulary', routes: ['GET /api/ai/models/available', 'GET /api/ai/my-schedules/events'] },
  {
    reason: 'owner-scoped',
    check: `${S}/routes/my-grants.routes.ts#readOwnDelegatedGrant`,
    routes: [
      'GET /api/ai/my-grants', 'POST /api/ai/my-grants', 'GET /api/ai/my-grants/:id', 'POST /api/ai/my-grants/:id/renew', 'POST /api/ai/my-grants/:id/revoke',
      'GET /api/ai/my-grants/requests', 'POST /api/ai/my-grants/requests/:id/allow', 'POST /api/ai/my-grants/requests/:id/refuse',
    ],
  },
  { reason: 'owner-scoped', check: `${S}/routes/mcp-clients.routes.ts#revokeOwnMcpClient`, routes: ['GET /api/ai/my-mcp-clients', 'POST /api/ai/my-mcp-clients', 'POST /api/ai/my-mcp-clients/:id/revoke'] },
  { reason: 'owner-scoped', check: `${S}/routes/my-memory.routes.ts#callerId`, routes: ['DELETE /api/ai/my-memory', 'GET /api/ai/my-memory', 'POST /api/ai/my-memory', 'DELETE /api/ai/my-memory/:id'] },
  {
    reason: 'owner-scoped',
    check: `${S}/routes/my-schedules.routes.ts#readOwnScheduledAction`,
    routes: [
      'GET /api/ai/my-schedules', 'DELETE /api/ai/my-schedules/:id', 'GET /api/ai/my-schedules/:id', 'POST /api/ai/my-schedules/:id/pause', 'POST /api/ai/my-schedules/:id/resume',
      'POST /api/ai/my-schedules/:id/stop', 'POST /api/ai/my-schedules/reminders', 'GET /api/ai/my-schedules/tasks', 'POST /api/ai/my-schedules/tasks/:id/stop',
    ],
  },
  { reason: 'owner-scoped', check: `${S}/routes/ai-cost.routes.ts#callerId`, routes: ['GET /api/ai/my-usage'] },
  {
    reason: 'owner-scoped',
    check: `${S}/routes/api-catalog-user.routes.ts#userIdOf`,
    routes: [
      'GET /api/api-catalog/user/connections', 'DELETE /api/api-catalog/user/connections/:id', 'POST /api/api-catalog/user/connections/api-key',
      'POST /api/api-catalog/user/oauth/:familyId/start', 'POST /api/api-catalog/user/proxy/call',
    ],
  },
  { reason: 'shared-vocabulary', routes: ['GET /api/api-catalog/user/connection-families'] },
  {
    reason: 'capability-link',
    check: `${S}/services/api-catalog/apiCatalogConnectionOAuth.service.ts#randomBytes`,
    note: 'Random session id and state; the answer is only the status of that sign-in.',
    routes: ['GET /api/api-catalog/user/oauth/callback', 'GET /api/api-catalog/user/oauth/session/:sessionId'],
  },
  { reason: 'own-profile', check: `${S}/routes/appearance.routes.ts#actorFromRequest`, routes: ['PUT /api/appearance/me', 'POST /api/appearance/me/reset', 'GET /api/appearance/session'] },
  { reason: 'shared-vocabulary', routes: ['GET /api/appearance/portal-theme/:portal', 'GET /api/appearance/presets/:swatchId', 'GET /api/platform/web-fonts'] },
  {
    reason: 'own-profile',
    check: `${S}/controllers/auth.controller.ts#requesterId`,
    routes: [
      'DELETE /api/auth/account', 'POST /api/auth/change-password', 'GET /api/auth/context', 'GET /api/auth/my-audit-logs',
      'DELETE /api/auth/sessions', 'GET /api/auth/sessions', 'DELETE /api/auth/sessions/:jti',
      'POST /api/auth/reauth', 'GET /api/auth/second-factor', 'POST /api/auth/second-factor/enrol', 'POST /api/auth/second-factor/confirm',
      'POST /api/auth/second-factor/recovery-codes', 'POST /api/auth/second-factor/turn-off',
    ],
  },
  {
    reason: 'shared-vocabulary',
    routes: ['GET /api/base-info/:id', 'GET /api/base-info/children', 'GET /api/base-info/options', 'GET /api/base-info/tree', 'GET /api/workflow-business-hours-calendar', 'GET /api/eua/settings', 'GET /api/eua/status'],
  },
  { reason: 'capability-link', check: `${S}/services/component-designer/publishCoordinator.service.ts#readDesignerStagingPreviewToken`, routes: ['GET /api/component-designer/preview/staging/:token'] },
  { reason: 'stateless', note: 'Adds one to a counter per component name.', routes: ['POST /api/component-usage/hit'] },
  { reason: 'stateless', note: 'Builds a file, or a sentence, from the rows in the request.', routes: ['POST /api/data-export', 'POST /api/dashboard-canvas/explain'] },
  {
    reason: 'filtered-by-access',
    check: `${S}/services/dashboard-canvas/dashboardCanvas.service.ts#assertDashboardPageAccess`,
    routes: [
      'GET /api/dashboard-canvas/comments', 'POST /api/dashboard-canvas/comments', 'POST /api/dashboard-canvas/draft-widget', 'GET /api/dashboard-canvas/pages/:pageId/config',
      'POST /api/dashboard-canvas/pages/:pageId/export', 'GET /api/dashboard-canvas/pages/:pageId/personalization', 'PUT /api/dashboard-canvas/pages/:pageId/personalization',
      'POST /api/dashboard-canvas/pages/:pageId/pivot', 'POST /api/dashboard-canvas/pages/:pageId/pivots', 'POST /api/dashboard-canvas/pages/:pageId/snapshots', 'POST /api/dashboard-canvas/pivot',
    ],
  },
  {
    reason: 'owner-scoped',
    check: `${S}/services/dashboard-canvas/dashboardCanvas.service.ts#assertMayManageDashboardSharing`,
    routes: ['GET /api/dashboard-canvas/pages/:pageId/access', 'PUT /api/dashboard-canvas/pages/:pageId/access'],
  },
  { reason: 'capability-link', check: `${S}/services/dashboard-canvas/dashboardCanvas.service.ts#randomUUID`, routes: ['GET /api/dashboard-canvas/snapshots/:id'] },
  {
    reason: 'filtered-by-access',
    check: `${S}/controllers/data-api.controller.ts#buildClientQuerySurfaceManifest`,
    note: 'Column names and filters of a model, never rows.',
    routes: ['GET /api/data-api/models/:id/query-surfaces/runtime', 'GET /api/data-api/resolve-edge-model'],
  },
  {
    reason: 'participant-scoped',
    check: `${S}/services/direct-messages/directMessage.service.ts#requireParticipant`,
    routes: [
      'POST /api/direct-messages/attachments', 'GET /api/direct-messages/attachments/:attachmentId', 'POST /api/direct-messages/threads', 'GET /api/direct-messages/threads/:threadId',
      'GET /api/direct-messages/threads/:threadId/messages', 'POST /api/direct-messages/threads/:threadId/messages', 'POST /api/direct-messages/threads/:threadId/read',
    ],
  },
  { reason: 'shared-vocabulary', note: 'Finds a person to write to: id and username, 20 at most.', routes: ['GET /api/direct-messages/recipients'] },
  {
    reason: 'filtered-by-access',
    check: `${S}/routes/docs.routes.ts#assertFunctionDocAccess`,
    routes: [
      'GET /api/docs', 'GET /api/docs/openapi.json', 'POST /api/docs/refresh', 'GET /api/docs/routes', 'GET /api/docs/routes/:functionId([^/]+)',
      'GET /api/docs/routes/:functionId([^/]+)/openapi.json', 'GET /api/docs/status',
    ],
  },
  {
    reason: 'owner-scoped',
    check: `${S}/routes/documents.routes.ts#readerOf`,
    note: 'Also the organization documents whose roles include the caller.',
    routes: [
      'GET /api/documents', 'POST /api/documents', 'DELETE /api/documents/:id', 'GET /api/documents/:id', 'GET /api/documents/:id/content',
      'GET /api/documents/search', 'POST /api/documents/upload',
    ],
  },
  {
    reason: 'stateless',
    note: 'AI help on the text or image in the request; rate limited per user.',
    routes: [
      'POST /api/eua/field-assist/alt-text', 'POST /api/eua/field-assist/autocomplete', 'POST /api/eua/field-assist/context-suggest', 'POST /api/eua/field-assist/extract-fields',
      'POST /api/eua/field-assist/fill-from-text', 'POST /api/eua/field-assist/ocr-image', 'POST /api/eua/field-assist/semantic-validate', 'POST /api/eua/field-assist/transform',
    ],
  },
  {
    reason: 'participant-scoped',
    check: `${S}/services/feedback/feedback.service.ts#assertCanView`,
    note: 'The submitter, the assignee and the Inbox roles.',
    routes: [
      'GET /api/feedback/:id', 'POST /api/feedback/:id/claim', 'POST /api/feedback/:id/messages', 'PATCH /api/feedback/:id/status', 'GET /api/feedback/attachments/:id',
      'GET /api/feedback/mine', 'GET /api/feedback/mine/:id', 'POST /api/feedback/mine/:id/mark-read', 'POST /api/feedback/mine/:id/messages',
    ],
  },
  {
    reason: 'filtered-by-access',
    check: `${S}/services/feedback/feedback.service.ts#assertInboxRole`,
    routes: [
      'POST /api/feedback/:id/text-tools/translate', 'POST /api/feedback/:id/text-tools/triage', 'POST /api/feedback/:id/text-tools/work-text',
      'GET /api/feedback/access', 'GET /api/feedback/inbox', 'GET /api/feedback/text-tools/status',
    ],
  },
  {
    reason: 'filtered-by-access',
    check: `${S}/services/feedback/feedbackPageAccess.ts#userCanOpenPage`,
    routes: [
      'GET /api/feedback/page-comments', 'GET /api/feedback/page-comments/:id', 'POST /api/feedback/page-comments/:id/replies',
      'DELETE /api/feedback/page-comments/:id/vote', 'PUT /api/feedback/page-comments/:id/vote',
    ],
  },
  {
    reason: 'known-gap',
    note: 'One board for everyone: any signed-in user also changes the ideas of others.',
    routes: ['GET /api/idea-foundry', 'POST /api/idea-foundry', 'GET /api/idea-foundry/homes', 'GET /api/idea-foundry/:id', 'PUT /api/idea-foundry/:id', 'PATCH /api/idea-foundry/:id'],
  },
  {
    reason: 'owner-scoped',
    check: `${S}/controllers/userNotifications.controller.ts#userId`,
    routes: [
      'GET /api/notifications', 'POST /api/notifications/:notificationId/read', 'POST /api/notifications/bell-seen', 'GET /api/notifications/preferences', 'PUT /api/notifications/preferences',
      'DELETE /api/notifications/preferences/:eventType', 'POST /api/notifications/read-all', 'GET /api/notifications/unread-count', 'GET /api/notifications/unseen-count',
    ],
  },
  { reason: 'filtered-by-access', check: `${S}/routes/packages.routes.ts#userCanLoadPackageUiModule`, routes: ['GET /api/packages/:id/ui/*'] },
  {
    reason: 'owner-scoped',
    check: `${S}/controllers/personalInbox.controller.ts#auth`,
    note: 'The inbox of the caller; the source of an item checks its own participants.',
    routes: [
      'GET /api/personal-inbox', 'POST /api/personal-inbox/dismiss-attention', 'GET /api/personal-inbox/folders', 'POST /api/personal-inbox/folders', 'DELETE /api/personal-inbox/folders/:folderId',
      'PATCH /api/personal-inbox/folders/:folderId', 'GET /api/personal-inbox/items/detail', 'POST /api/personal-inbox/items/folders', 'POST /api/personal-inbox/items/forward',
      'POST /api/personal-inbox/items/permanent-delete', 'POST /api/personal-inbox/items/reply', 'POST /api/personal-inbox/mark-unread', 'GET /api/personal-inbox/summary',
    ],
  },
  { reason: 'shared-vocabulary', routes: ['GET /api/personal-inbox/correspondence-vocab'] },
  { reason: 'filtered-by-access', check: `${S}/controllers/platform.controller.ts#canAccessManagedFunction`, routes: ['GET /api/platform/page-bundle'] },
  { reason: 'filtered-by-access', check: `${S}/controllers/platform.controller.ts#userCanOpenDesignerPage`, routes: ['GET /api/platform/published-designer-pages/by-path'] },
  { reason: 'shared-vocabulary', note: 'Header, menu frame and footer of a portal, which its visitors see anyway.', routes: ['GET /api/platform/published-shell-layouts/:shellKey'] },
  {
    reason: 'own-profile',
    check: `${S}/controllers/profile.controller.ts#userId`,
    routes: [
      'GET /api/profile', 'PUT /api/profile', 'PUT /api/profile/me', 'GET /api/profile/me/attributes-summary', 'GET /api/profile/me/dashboard-layout', 'PUT /api/profile/me/dashboard-layout',
      'GET /api/profile/me/editable-attributes', 'PUT /api/profile/me/editable-attributes', 'GET /api/profile/me/editable-fields', 'PUT /api/profile/me/editable-fields',
      'PUT /api/profile/me/grid-column-layouts', 'GET /api/profile/me/linked-identities',
    ],
  },
  {
    reason: 'owner-scoped',
    check: `${S}/services/record-events/recordEvents.service.ts#assertCanReadSubjectEvents`,
    note: 'verify checks a signature; http-log only says whether a log of a request id is still there.',
    routes: [
      'GET /api/record-events', 'GET /api/record-events/:id', 'GET /api/record-events/devices', 'GET /api/record-events/export',
      'POST /api/record-events/export/verify', 'GET /api/record-events/http-log',
    ],
  },
  {
    reason: 'shared-vocabulary',
    note: 'Demo rows of the component catalog, open to change by design; no real data.',
    routes: [
      'GET /api/sample-mock/lookups', 'GET /api/sample-mock/records', 'POST /api/sample-mock/records', 'DELETE /api/sample-mock/records/:id', 'GET /api/sample-mock/records/:id',
      'PATCH /api/sample-mock/records/:id', 'PATCH /api/sample-mock/records/:id/approve', 'PATCH /api/sample-mock/records/:id/lock', 'POST /api/sample-mock/records/bulk',
    ],
  },
  { reason: 'owner-scoped', check: `${S}/controllers/userMessageDispatches.controller.ts#getUserMessageDispatchById`, routes: ['GET /api/user-message-dispatches', 'GET /api/user-message-dispatches/:dispatchId'] },
  { reason: 'filtered-by-access', check: `${S}/middleware/usersListAccess.middleware.ts#requireUsersListAccess`, routes: ['GET /api/users/:id/avatar-xs'] },
  {
    reason: 'owner-scoped',
    check: `${S}/controllers/workItemDelegationRules.controller.ts#deleteOwnDelegationRule`,
    routes: ['GET /api/work-item-delegation-rules', 'POST /api/work-item-delegation-rules', 'DELETE /api/work-item-delegation-rules/:ruleId'],
  },
  {
    reason: 'owner-scoped',
    check: `${S}/controllers/workItemSavedFilters.controller.ts#deleteOwnSavedFilter`,
    routes: ['GET /api/work-item-saved-filters', 'POST /api/work-item-saved-filters', 'DELETE /api/work-item-saved-filters/:filterId'],
  },
  {
    reason: 'participant-scoped',
    check: `${S}/domain/workflow/engine/workItemService.ts#isActorEligibleForWorkItem`,
    routes: [
      'GET /api/workflow-work-items/:workItemId', 'GET /api/workflow-work-items/:workItemId/attachments', 'POST /api/workflow-work-items/:workItemId/attachments',
      'DELETE /api/workflow-work-items/:workItemId/attachments/:attachmentId', 'GET /api/workflow-work-items/:workItemId/attachments/:attachmentId', 'POST /api/workflow-work-items/:workItemId/claim',
      'GET /api/workflow-work-items/:workItemId/comments', 'POST /api/workflow-work-items/:workItemId/comments', 'POST /api/workflow-work-items/:workItemId/complete',
      'POST /api/workflow-work-items/:workItemId/forward', 'GET /api/workflow-work-items/:workItemId/transitions', 'GET /api/workflow-work-items/inbox', 'POST /api/workflow-work-items/instance/:instanceId',
    ],
  },
];

const REPO_ROOT = path.resolve(__dirname, '..', '..', '..');
const METADATA_DIR = path.join(REPO_ROOT, 'workspace', 'server-functions', 'builtin');
const keyOf = (route: Pick<InventoryRoute, 'method' | 'path'>): string => `${route.method} ${route.path}`;
const NEEDS_CHECK: readonly Reason[] = ['owner-scoped', 'own-profile', 'participant-scoped', 'filtered-by-access', 'capability-link'];

describe('route authorization (#327 A5)', () => {
  const undecided = collectApiRoutes()
    .filter((route) => route.exposure === 'internal' && route.routeCheck !== 'role')
    .map(keyOf);
  const listed = authenticatedByDesign.flatMap((entry) => entry.routes);

  it('gives every internal route a role guard or a reason', () => {
    const missing = undecided.filter((key) => !listed.includes(key));
    expect(missing, 'Add a role guard, or an entry to authenticatedByDesign after reading the handler').toEqual([]);
  });

  it('has no entry that is unused or written twice', () => {
    expect(listed.filter((key) => !undecided.includes(key))).toEqual([]);
    expect(listed.filter((key, index) => listed.indexOf(key) !== index)).toEqual([]);
  });

  it('names a function that exists for every limit, and explains the rest', () => {
    for (const entry of authenticatedByDesign) {
      if (NEEDS_CHECK.includes(entry.reason)) expect(entry.check, entry.routes[0]).toBeTruthy();
      if (entry.reason === 'stateless' || entry.reason === 'known-gap') expect(entry.note, entry.routes[0]).toBeTruthy();
      if (!entry.check) continue;
      const [file, name] = entry.check.split('#');
      expect(fs.readFileSync(path.join(REPO_ROOT, file), 'utf8'), entry.check).toMatch(new RegExp(`\\b${name}\\b`));
    }
  });
});

describe('shipped access lists (#327 A2)', () => {
  /** What a signed-in user does with their own account. Every other shipped list names a base role. */
  const SELF_SERVICE = [
    'fn-auth-change-my-password', 'fn-auth-delete-account', 'fn-profile-get', 'fn-profile-save', 'fn-profile-update-my-account',
  ];
  type Shipped = { id: string; accessControl?: { accessMode?: string; allowRoles?: string[]; allowUsers?: string[]; denyUsers?: string[] } };
  const files = fs.readdirSync(METADATA_DIR).filter((name) => name.endsWith('.json'));

  it.each(files)('%s opens nothing to an ordinary user', (name) => {
    const { id, accessControl } = JSON.parse(fs.readFileSync(path.join(METADATA_DIR, name), 'utf8')) as Shipped;
    if (!accessControl) return;
    expect(accessControl.allowUsers ?? []).toEqual([]);
    expect(accessControl.denyUsers ?? []).toEqual([]);
    if (SELF_SERVICE.includes(id)) {
      expect(accessControl.accessMode).toBe('authenticated');
      return;
    }
    expect(accessControl.accessMode).toBe('specific');
    expect(accessControl.allowRoles?.length).toBeGreaterThan(0);
    expect(accessControl.allowRoles?.filter((role) => !(BASE_ROLES as readonly string[]).includes(role))).toEqual([]);
  });
});

describe('routes that no access list opens', () => {
  it('covers settings, files, functions, SQL and role assignment, and leaves the user connections', () => {
    for (const [method, url] of [
      ['PUT', '/api/users/5/roles'], ['GET', '/api/settings'], ['PUT', '/api/settings/anything'], ['GET', '/api/file-manager/content'],
      ['PUT', '/api/functions/x'], ['POST', '/api/sql-console/run'], ['GET', '/api/http-connections'], ['PUT', '/API/Settings/x'],
    ]) expect(isNeverDelegatedRoute(method, url), `${method} ${url}`).toBe(true);
    for (const [method, url] of [
      ['GET', '/api/users'], ['PUT', '/api/users/5'], ['GET', '/api/roles'], ['GET', '/api/api-catalog/user/connections'], ['GET', '/api/settings-other'],
    ]) expect(isNeverDelegatedRoute(method, url), `${method} ${url}`).toBe(false);
  });
});

/** The metadata folder may be missing, as on a fresh install or after a failed copy. */
vi.mock('../../../src/server/services/builtinFunctionRegistry.service', () => ({
  builtinFunctionRegistry: { ensureLoaded: async () => undefined, resolve: () => null },
}));

describe('without any metadata file', () => {
  let server: http.Server;
  let baseUrl = '';

  beforeAll(async () => {
    const app = express();
    app.use((req, _res, next) => {
      req.auth = { userId: 7, email: 'staff@example.test', role: 'STAFF', roles: ['STAFF'] };
      next();
    });
    const { createBuiltInRouteGuard } = await import('../../../src/server/middleware/builtInFunctionAccess.middleware');
    // The guard as each router mounts it, read from the source: loading the routers needs a database.
    for (const [file, mount] of [
      ['users', '/api/users'], ['users', '/api/roles'], ['settings', '/api/settings'], ['file-manager', '/api/file-manager'],
    ]) {
      const source = fs.readFileSync(path.join(REPO_ROOT, S, 'routes', `${file}.routes.ts`), 'utf8');
      const roles = /createBuiltInRouteGuard\(\s*'([^']+)'\s*\)/.exec(source)?.[1];
      expect(source, file).toContain(`app.use('${mount}', routeGuard`);
      app.use(mount, createBuiltInRouteGuard(roles ?? 'authenticated'), (_req, res) => { res.json({ open: true }); });
    }
    server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => { server.once('listening', resolve); });
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(async () => { await new Promise((resolve) => { server.close(resolve); }); });

  it.each(['/api/users', '/api/users/1', '/api/roles', '/api/settings', '/api/file-manager/entries'])('%s refuses an ordinary user', async (url) => {
    expect((await fetch(`${baseUrl}${url}`)).status).toBe(403);
  });
});
