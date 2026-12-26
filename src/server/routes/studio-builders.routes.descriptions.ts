import type { OperationDefinition } from '../services/api-catalog/operationRegistry';
import { coreOperation, NO_INPUT } from '../services/api-catalog/coreOperation';
import type { OperationInputSchema } from '../../shared/api/contracts/api-catalog/types';

/**
 * #321 Phase 2 — description contract of the Studio builder modules: component-designer.routes.ts
 * (Client Components drafts, publishing, comments, folder permissions, data connectors),
 * component-usage.routes.ts, dashboard-canvas.routes.ts (sharing and snapshots), idea-foundry.routes.ts
 * and access-assistant.routes.ts.
 *
 * Builder work is `sensitive`: a component or a dashboard is shared by every page that uses it. The
 * editors' own calls (whole-document saves, runtime preview, code sync, validation, widget pivots,
 * personalization) and file transfers are marked in nonOperationRoutes.ts. Whole-object writes are
 * described only as composites that read the current value first (folder permissions, dashboard
 * sharing, page function access), so a partial chat call never clears data.
 */

const draftId = { type: 'string', description: 'Component draft id (from core.components.listDrafts).', minLength: 1, maxLength: 200 } as const;
const connectorId = { type: 'string', description: 'Data connector id (from core.components.listConnectors).', minLength: 1, maxLength: 200 } as const;
const dashboardPageId = { type: 'string', description: 'Dashboard page id: the designer draft id of the dashboard page (from core.components.listDrafts).', minLength: 1, maxLength: 200 } as const;
const roleList = (description: string) => ({ type: 'array', description, items: { type: 'string' } } as const);

const byDraft: OperationInputSchema = {
  type: 'object',
  properties: { id: draftId },
  required: ['id'],
  additionalProperties: false,
};

const readDraft = (
  id: string,
  path: string,
  summary: string,
  purpose: string,
  fields: ReadonlyArray<{ name: string; description: string }>,
  input: OperationInputSchema = byDraft,
): OperationDefinition => coreOperation(id, {
  routes: [{ method: 'GET', path }],
  summary,
  purpose,
  input,
  output: { fields },
  risk: 'read',
  tags: ['idempotent'],
});

const strList = (value: unknown): string[] => (
  Array.isArray(value) ? value.map((item) => String(item).trim()).filter(Boolean) : []
);

type AccessControlShape = {
  accessMode?: string;
  allowRoles?: string[];
  allowUsers?: string[];
  denyRoles?: string[];
  denyUsers?: string[];
};
type DashboardAccess = {
  accessControl?: AccessControlShape | null;
  accessPermission?: string;
  embedAllowedOrigins?: string[];
} | null;

type AccessAssistantContext = {
  surfaces?: Array<{ functions?: Array<{ id?: string; allowed?: boolean }> }>;
};

export const STUDIO_BUILDER_OPERATIONS: OperationDefinition[] = [
  // Client Components (Component Designer) drafts.
  coreOperation('core.components.listDrafts', {
    routes: [{ method: 'GET', path: '/api/component-designer/drafts' }],
    summary: 'Lists the Client Components (designer pages, shells and templates) I may build in.',
    purpose: 'Find a component or designer page by name or folder to open, publish, rename or delete; also the source of dashboard page ids.',
    lookupFor: 'component',
    input: NO_INPUT,
    output: {
      fields: [
        { name: 'items', description: 'Components: id, name, folder, catalogKind (custom, shell or template), isBuiltIn, createdAt, updatedAt, createdBy, updatedBy.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  readDraft('core.components.getDraft', '/api/component-designer/drafts/:id',
    'Reads one component draft with its document and data bindings.',
    'Look inside a component, optionally at an older saved version; to find it by its folder path use core.components.getDraftByPath.',
    [
      { name: 'draft', description: 'The draft: id, name, folder, catalogKind, document (node tree), bindingDefinitions, metadata (version, stateVersion, timestamps).' },
    ],
    {
      type: 'object',
      properties: {
        id: draftId,
        version: { type: 'integer', description: 'Saved version number to read (from core.components.listVersions); omit for the current draft.', minimum: 1 },
      },
      required: ['id'],
      additionalProperties: false,
    }),
  readDraft('core.components.getDraftByPath', '/api/component-designer/drafts/by-path',
    'Reads one component draft by its component path (folder/name).',
    'Open a component when only its path is known, such as from a page loader reference; with an id use core.components.getDraft.',
    [
      { name: 'draft', description: 'The draft: id, name, folder, catalogKind, document (node tree), bindingDefinitions, metadata.' },
    ],
    {
      type: 'object',
      properties: {
        path: { type: 'string', description: 'Component path, folder and name joined by a slash, such as general/sales-board, or a pinned loader reference such as general/sales-board@v2.', minLength: 1, maxLength: 300 },
        version: { type: 'integer', description: 'Saved version number to read; omit for the current draft.', minimum: 1 },
      },
      required: ['path'],
      additionalProperties: false,
    }),
  readDraft('core.components.listVersions', '/api/component-designer/drafts/:id/versions',
    'Lists the published (or saved) versions of a component.',
    'Answer which versions a component has before a rollback.',
    [
      { name: 'items', description: 'Versions: id, name, folder, version number, createdAt, updatedAt, createdBy, updatedBy.' },
    ]),
  readDraft('core.components.getPublishState', '/api/component-designer/drafts/:id/publish-state',
    'Reads whether a component is published, its live version and whether it has unpublished changes.',
    'Check what is live before publishing or rolling back a component.',
    [
      { name: 'state', description: 'lifecycle (draft, saved or published), componentPath, publishedVersion, loaderRef, publishedAt, hasUnpublishedChanges, versionHistory.' },
    ]),
  readDraft('core.components.getPublishDiff', '/api/component-designer/drafts/:id/publish-diff',
    'Counts what changed in a component draft since its published version.',
    'See how big a publish would be before publishing.',
    [
      { name: 'diff', description: 'componentPath, publishedVersion, nodesAdded, nodesRemoved, nodesChanged, propsChanged.' },
    ]),
  readDraft('core.components.getUsage', '/api/component-designer/drafts/:id/usage',
    'Lists the pages and mounts that use a component.',
    'Answer "where is this component used" before changing or deleting it; for components nobody opens use core.components.listUnused.',
    [
      { name: 'usage', description: 'pages: pageKey, title, loaderKind, ownerPackageId, mounts; workflows (always empty, not tracked).' },
    ]),
  readDraft('core.components.listAuditLog', '/api/component-designer/drafts/:id/audit-log',
    'Lists who changed a component draft and what changed in each save.',
    'Answer "who changed this component and when".',
    [
      { name: 'entries', description: 'Saves: id, actor, at (time), versionHint, changes (node-level changes).' },
    ]),
  readDraft('core.components.listComments', '/api/component-designer/drafts/:id/comments',
    'Lists the review comments on a component draft.',
    'Read the review discussion on a component.',
    [
      { name: 'comments', description: 'Comments: id, nodeId (the element it is pinned to, or null), body, author, createdAt, resolvedAt.' },
    ]),
  coreOperation('core.components.addComment', {
    routes: [{ method: 'POST', path: '/api/component-designer/drafts/:id/comments' }],
    summary: 'Adds a review comment to a component draft.',
    purpose: 'Leave feedback on a component for its builder.',
    input: {
      type: 'object',
      properties: {
        id: draftId,
        body: { type: 'string', description: 'Comment text.', minLength: 1, maxLength: 4000 },
        nodeId: { type: 'string', description: 'Id of the element to pin the comment to (from the draft document); omit for the whole component.', maxLength: 200 },
      },
      required: ['id', 'body'],
      additionalProperties: false,
    },
    risk: 'write',
  }),
  coreOperation('core.components.resolveComment', {
    routes: [{ method: 'POST', path: '/api/component-designer/drafts/:id/comments/:commentId/resolve' }],
    summary: 'Marks a review comment on a component draft as resolved.',
    purpose: 'Close a review comment once it has been handled.',
    input: {
      type: 'object',
      properties: {
        id: draftId,
        commentId: { type: 'string', description: 'Comment id (from core.components.listComments).', minLength: 1, maxLength: 200 },
      },
      required: ['id', 'commentId'],
      additionalProperties: false,
    },
    risk: 'write',
    tags: ['idempotent'],
  }),
  coreOperation('core.components.createDraft', {
    routes: [{ method: 'POST', path: '/api/component-designer/drafts' }],
    summary: 'Creates a new, empty component draft in a folder.',
    purpose: 'Start a new designer page, shell or template; to copy an existing one use core.components.duplicateDraft.',
    input: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Component name, used in its path.', minLength: 1, maxLength: 200 },
        folder: { type: 'string', description: 'Folder to create it in; defaults to general.', maxLength: 200 },
        catalogKind: { type: 'string', description: 'Kind of component: custom (default), shell or template.', enum: ['custom', 'shell', 'template'] },
      },
      required: ['name'],
      additionalProperties: false,
    },
    risk: 'sensitive',
  }),
  coreOperation('core.components.duplicateDraft', {
    routes: [{ method: 'POST', path: '/api/component-designer/drafts' }],
    summary: 'Copies an existing component draft under a new name.',
    purpose: 'Start a new component from an existing one.',
    input: {
      type: 'object',
      properties: {
        duplicateFromId: draftId,
        name: { type: 'string', description: 'Name of the copy; defaults to the source name with a suffix.', maxLength: 200 },
        folder: { type: 'string', description: 'Folder of the copy; defaults to the source folder.', maxLength: 200 },
      },
      required: ['duplicateFromId'],
      additionalProperties: false,
    },
    risk: 'sensitive',
  }),
  coreOperation('core.components.updateDraftDetails', {
    routes: [{ method: 'PUT', path: '/api/component-designer/drafts/:id' }],
    summary: 'Renames a component draft, moves it to another folder or changes its kind without touching its content.',
    purpose: 'Tidy up a component\'s name, folder or kind; its document and bindings are kept as they are.',
    input: {
      type: 'object',
      properties: {
        id: draftId,
        name: { type: 'string', description: 'New name.', minLength: 1, maxLength: 200 },
        folder: { type: 'string', description: 'New folder.', minLength: 1, maxLength: 200 },
        catalogKind: { type: 'string', description: 'New kind: custom, shell or template.', enum: ['custom', 'shell', 'template'] },
      },
      required: ['id'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    tags: ['idempotent'],
  }),
  coreOperation('core.components.deleteDraft', {
    routes: [{ method: 'DELETE', path: '/api/component-designer/drafts/:id' }],
    summary: 'Deletes a component draft (built-in and package components cannot be deleted).',
    purpose: 'Remove a component nobody needs; check core.components.getUsage first.',
    input: byDraft,
    risk: 'sensitive',
    tags: ['destructive'],
  }),
  coreOperation('core.components.publish', {
    routes: [{ method: 'POST', path: '/api/component-designer/drafts/:id/publish' }],
    summary: 'Publishes the current component draft as its next live version.',
    purpose: 'Make draft changes live on every page that uses the component.',
    input: byDraft,
    output: { fields: [{ name: 'state', description: 'New publish state: publishedVersion, loaderRef, publishedAt, hasUnpublishedChanges.' }] },
    risk: 'sensitive',
  }),
  coreOperation('core.components.rollback', {
    routes: [{ method: 'POST', path: '/api/component-designer/drafts/:id/rollback' }],
    summary: 'Makes an earlier published version of a component live again.',
    purpose: 'Undo a bad publish; the draft itself is not changed.',
    input: {
      type: 'object',
      properties: {
        id: draftId,
        version: { type: 'integer', description: 'Published version number to make live (from core.components.listVersions).', minimum: 1 },
      },
      required: ['id', 'version'],
      additionalProperties: false,
    },
    risk: 'sensitive',
  }),
  coreOperation('core.components.createStagingPreview', {
    routes: [{ method: 'POST', path: '/api/component-designer/drafts/:id/staging-preview' }],
    summary: 'Creates a temporary preview link of a component draft before it is published.',
    purpose: 'Let someone look at unpublished changes.',
    input: byDraft,
    output: { fields: [{ name: 'previewPath', description: 'Studio path of the preview.' }, { name: 'token', description: 'Preview token.' }, { name: 'expiresAt', description: 'When the link stops working.' }] },
    risk: 'write',
  }),
  coreOperation('core.components.duplicateShellLayout', {
    routes: [{ method: 'POST', path: '/api/component-designer/shells/duplicate' }],
    summary: 'Copies a shell layout draft under a new shell key.',
    purpose: 'Start a new portal shell (header, sidebar, footer) from an existing one.',
    input: {
      type: 'object',
      properties: {
        sourceShellKey: { type: 'string', description: 'Shell key to copy (from core.platform.listShells).', minLength: 1, maxLength: 200 },
        targetShellKey: { type: 'string', description: 'Shell key of the new layout.', minLength: 1, maxLength: 200 },
      },
      required: ['sourceShellKey', 'targetShellKey'],
      additionalProperties: false,
    },
    risk: 'sensitive',
  }),

  // Component catalogs.
  coreOperation('core.components.listSystemComponents', {
    routes: [{ method: 'GET', path: '/api/component-designer/catalog/system-components' }],
    summary: 'Lists the built-in building blocks of the designer palette.',
    purpose: 'Answer which controls and widgets the designer offers.',
    input: NO_INPUT,
    output: { fields: [{ name: 'items', description: 'Palette items: id, label, category, icon, nodeType, canHaveChildren.' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.components.listReusableComponents', {
    routes: [{ method: 'GET', path: '/api/component-designer/catalog/reusable-components' }],
    summary: 'Lists the components that can be placed inside other components.',
    purpose: 'Answer which saved and package components can be reused in a page.',
    input: NO_INPUT,
    output: { fields: [{ name: 'items', description: 'Palette items made from components: id, label, category, icon, sourceRef (component id).' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.components.listUnused', {
    routes: [{ method: 'GET', path: '/api/component-designer/catalog/unused-components' }],
    summary: 'Lists designer components that nobody has opened recently.',
    purpose: 'Find components to clean up; for where one component is placed use core.components.getUsage.',
    input: NO_INPUT,
    output: { fields: [{ name: 'components', description: 'Components: draftId, name, lastHitAt (last time opened, or null).' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),

  // Builder folder permissions.
  coreOperation('core.components.getFolderPermissions', {
    routes: [{ method: 'GET', path: '/api/component-designer/folder-permissions' }],
    summary: 'Reads which roles may build in each Client Components folder.',
    purpose: 'Answer who can edit components in a folder.',
    input: NO_INPUT,
    output: {
      fields: [
        { name: 'defaultRoles', description: 'Roles that may build in folders without their own list.' },
        { name: 'folderPermissions', description: 'Map of folder name to the roles allowed in it.' },
        { name: 'updatedAt', description: 'Last change time.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.components.setFolderPermissions', {
    routes: [
      { method: 'GET', path: '/api/component-designer/folder-permissions' },
      { method: 'PUT', path: '/api/component-designer/folder-permissions' },
    ],
    summary: 'Sets which roles may build in one Client Components folder, or the default roles (admins only).',
    purpose: 'Give or take builder access to a folder; other folders keep their roles.',
    input: {
      type: 'object',
      properties: {
        folder: { type: 'string', description: 'Folder name; required with roles.', minLength: 1, maxLength: 200 },
        roles: roleList('Roles allowed in the folder, replacing its current list; an empty list falls back to the default roles.'),
        defaultRoles: roleList('Roles allowed in folders without their own list.'),
      },
      additionalProperties: false,
    },
    risk: 'sensitive',
    run: async (args, { dispatch }) => {
      const path = '/api/component-designer/folder-permissions';
      const body: { defaultRoles?: string[]; folderPermissions?: Record<string, string[]> } = {};
      if (Array.isArray(args.defaultRoles)) body.defaultRoles = strList(args.defaultRoles);
      if (typeof args.folder === 'string' && args.folder.trim() && Array.isArray(args.roles)) {
        const current = await dispatch({ method: 'GET', path });
        if (current.statusCode >= 300) return current;
        const map = { ...((current.body as { folderPermissions?: Record<string, string[]> } | null)?.folderPermissions ?? {}) };
        const roles = strList(args.roles);
        if (roles.length > 0) map[args.folder.trim()] = roles; else delete map[args.folder.trim()];
        body.folderPermissions = map;
      }
      if (!body.defaultRoles && !body.folderPermissions) {
        return { statusCode: 400, body: { error: 'Give folder and roles, or defaultRoles.' } };
      }
      return dispatch({ method: 'PUT', path, body });
    },
  }),

  // Data connectors (external REST / GraphQL / static file sources of designer pages).
  coreOperation('core.components.listConnectors', {
    routes: [{ method: 'GET', path: '/api/component-designer/connectors' }],
    summary: 'Lists the data connectors designer pages read from.',
    purpose: 'Find a connector to query or delete.',
    lookupFor: 'data connector',
    input: NO_INPUT,
    output: { fields: [{ name: 'items', description: 'Connectors: id, name, connectorType (rest-external, graphql or static-file), baseUrl, defaultPath, staticFilePath, authKind, hasAuthToken (the token itself is never returned), updatedAt.' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.components.queryConnector', {
    routes: [{ method: 'GET', path: '/api/component-designer/connectors/:id/query' }],
    summary: 'Fetches rows (or one row) through a data connector.',
    purpose: 'See what data a connector returns.',
    input: {
      type: 'object',
      properties: {
        id: connectorId,
        path: { type: 'string', description: 'Path under the connector base URL; defaults to its default path.', maxLength: 500 },
        file: { type: 'string', description: 'For a static-file connector, the file path to read; defaults to its file.', maxLength: 500 },
        op: { type: 'string', description: 'list (default) for many rows, or detail for one row.', enum: ['list', 'detail'] },
        recordId: { type: 'string', description: 'Key of the row to read when op is detail.', maxLength: 200 },
        primaryKey: { type: 'string', description: 'Field that holds the row key when op is detail.', maxLength: 200 },
      },
      required: ['id'],
      additionalProperties: false,
    },
    output: { fields: [{ name: 'data', description: 'Rows returned (or one row for detail).' }, { name: 'total', description: 'Number of rows.' }] },
    risk: 'read',
    tags: ['idempotent', 'open-world'],
    run: async (args, { dispatch }) => {
      const query: Record<string, string> = {};
      for (const [from, to] of [['path', 'path'], ['file', 'file'], ['op', 'op'], ['recordId', 'id'], ['primaryKey', 'primaryKey']] as const) {
        const value = args[from];
        if (typeof value === 'string' && value.trim()) query[to] = value.trim();
      }
      return dispatch({
        method: 'GET',
        path: `/api/component-designer/connectors/${encodeURIComponent(String(args.id))}/query`,
        query,
      });
    },
  }),
  coreOperation('core.components.deleteConnector', {
    routes: [{ method: 'DELETE', path: '/api/component-designer/connectors/:id' }],
    summary: 'Deletes a data connector.',
    purpose: 'Remove a data source no page uses any more.',
    input: { type: 'object', properties: { id: connectorId }, required: ['id'], additionalProperties: false },
    risk: 'sensitive',
    tags: ['destructive'],
  }),

  // Component usage statistics.
  coreOperation('core.componentUsage.list', {
    routes: [{ method: 'GET', path: '/api/component-usage' }],
    summary: 'Lists how often each component was opened, by kind (admins only).',
    purpose: 'Answer which designer pages, package screens, shells or server functions are used most or least.',
    input: {
      type: 'object',
      properties: {
        kind: { type: 'string', description: 'Kind of component: designer (default), package, shell or server-function.', enum: ['designer', 'package', 'shell', 'server-function'] },
      },
      additionalProperties: false,
    },
    output: { fields: [{ name: 'entries', description: 'componentName, kind, lastHitAt, hitCount, hits30d, hits90d, hits365d.' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),

  // Dashboard canvas sharing and snapshots.
  coreOperation('core.dashboardCanvas.getAccess', {
    routes: [{ method: 'GET', path: '/api/dashboard-canvas/pages/:pageId/access' }],
    summary: 'Reads who a dashboard page is shared with and what they may do.',
    purpose: 'Answer who can see or personalize a dashboard.',
    input: { type: 'object', properties: { pageId: dashboardPageId }, required: ['pageId'], additionalProperties: false },
    output: {
      fields: [
        { name: 'access', description: 'null when never shared; otherwise accessControl (accessMode public, authenticated or specific; allowRoles, allowUsers, denyRoles, denyUsers), accessPermission (view or personalize), ownerUserId, embedAllowedOrigins.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.dashboardCanvas.setAccess', {
    routes: [
      { method: 'GET', path: '/api/dashboard-canvas/pages/:pageId/access' },
      { method: 'PUT', path: '/api/dashboard-canvas/pages/:pageId/access' },
    ],
    summary: 'Changes who may open a dashboard page and whether they may personalize it (owner or admin).',
    purpose: 'Share a dashboard with everyone, signed-in users or chosen roles; people and embed sites already listed are kept.',
    input: {
      type: 'object',
      properties: {
        pageId: dashboardPageId,
        accessMode: { type: 'string', description: 'public (anyone, even signed out), authenticated (any signed-in user) or specific (only listed roles and people).', enum: ['public', 'authenticated', 'specific'] },
        addRoles: roleList('Roles to allow (specific mode).'),
        removeRoles: roleList('Roles to stop allowing.'),
        permission: { type: 'string', description: 'What viewers may do: view, or personalize (rearrange and add their own widgets).', enum: ['view', 'personalize'] },
      },
      required: ['pageId'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    run: async (args, { dispatch }) => {
      const path = `/api/dashboard-canvas/pages/${encodeURIComponent(String(args.pageId))}/access`;
      const current = await dispatch({ method: 'GET', path });
      if (current.statusCode >= 300) return current;
      const access = (current.body as { access?: DashboardAccess } | null)?.access ?? null;
      const acl: AccessControlShape = access?.accessControl ?? {};
      const removed = new Set(strList(args.removeRoles).map((role) => role.toUpperCase()));
      const allowRoles = [...new Set([...(acl.allowRoles ?? []), ...strList(args.addRoles).map((role) => role.toUpperCase())])]
        .filter((role) => !removed.has(role.toUpperCase()));
      return dispatch({
        method: 'PUT',
        path,
        body: {
          accessControl: {
            accessMode: typeof args.accessMode === 'string' ? args.accessMode : (acl.accessMode ?? 'authenticated'),
            allowRoles,
            allowUsers: acl.allowUsers ?? [],
            denyRoles: acl.denyRoles ?? [],
            denyUsers: acl.denyUsers ?? [],
          },
          accessPermission: typeof args.permission === 'string' ? args.permission : (access?.accessPermission ?? 'view'),
          embedAllowedOrigins: access?.embedAllowedOrigins ?? [],
        },
      });
    },
  }),
  coreOperation('core.dashboardCanvas.getSnapshot', {
    routes: [{ method: 'GET', path: '/api/dashboard-canvas/snapshots/:id' }],
    summary: 'Reads a frozen snapshot of a dashboard taken at one moment.',
    purpose: 'Look at the numbers a shared dashboard snapshot holds.',
    input: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Snapshot id (from a shared snapshot link).', minLength: 1, maxLength: 200 } },
      required: ['id'],
      additionalProperties: false,
    },
    output: {
      fields: [
        { name: 'snapshot', description: 'id, pageId, payload (frozen widget results and takenAt), createdBy, createdAt, expiresAt, banner.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),

  // Idea Foundry.
  coreOperation('core.ideaFoundry.list', {
    routes: [{ method: 'GET', path: '/api/idea-foundry' }],
    summary: 'Lists the product ideas registered in Idea Foundry.',
    purpose: 'Find an idea or answer which ideas exist, how important they are and how far along.',
    lookupFor: 'idea',
    input: NO_INPUT,
    output: {
      fields: [
        { name: 'items', description: 'Ideas: id, title, description, importance, scale, maturity (defining, cooking-idea, in-production, ready-to-use), targetKind, packageTitle, sectionTitle, decisionMaker, collaborators, models, createdAt, updatedAt, canEdit (whether the signed-in user may change the idea).' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.ideaFoundry.listHomes', {
    routes: [{ method: 'GET', path: '/api/idea-foundry/homes' }],
    summary: 'Lists the installed packages and their sections that an idea can belong to.',
    purpose: 'Answer where in an existing package a new idea could live.',
    input: NO_INPUT,
    output: { fields: [{ name: 'items', description: 'Packages: packageId, displayName, icon, sections (key, title).' }] },
    risk: 'read',
    tags: ['idempotent'],
  }),

  // Access Assistant (function access of one page, for a user or a role).
  coreOperation('core.accessAssistant.getContext', {
    routes: [{ method: 'GET', path: '/api/access-assistant/context' }],
    summary: 'Lists the server functions a page uses and, for a user or role, which of them are allowed.',
    purpose: 'Answer what a user or role may do on a page before changing it with core.accessAssistant.setFunctionAccess.',
    input: {
      type: 'object',
      properties: {
        pageKey: { type: 'string', description: 'Page key (from core.platform.listPageModules).', minLength: 1, maxLength: 200 },
        entityKind: { type: 'string', description: 'Whose access to show: user or role.', enum: ['user', 'role'] },
        entityKey: { type: 'string', description: 'User id (from core.users.list) when entityKind is user, or role name when it is role.', maxLength: 200 },
      },
      required: ['pageKey'],
      additionalProperties: false,
    },
    output: {
      fields: [
        { name: 'pageTitle', description: 'Page title.' },
        { name: 'eligibility', description: 'Whether the page has an access map (eligible, reason).' },
        { name: 'surfaces', description: 'Page parts: surfaceId, title, functions (id, name, method, path, blurb, allowed, editable).' },
        { name: 'entityLabel', description: 'Name of the user or role shown.' },
        { name: 'adminBypass', description: 'True when the user or role bypasses function checks (admin, developer).' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.accessAssistant.setFunctionAccess', {
    routes: [
      { method: 'GET', path: '/api/access-assistant/context' },
      { method: 'PUT', path: '/api/access-assistant/context' },
    ],
    summary: 'Allows or blocks a user or role on chosen server functions of one page.',
    purpose: 'Grant or remove what a user or role may do on a page; functions not named keep their current state.',
    input: {
      type: 'object',
      properties: {
        pageKey: { type: 'string', description: 'Page key (from core.platform.listPageModules).', minLength: 1, maxLength: 200 },
        entityKind: { type: 'string', description: 'Whose access to change: user or role.', enum: ['user', 'role'] },
        entityKey: { type: 'string', description: 'User id (from core.users.list) when entityKind is user, or role name when it is role.', minLength: 1, maxLength: 200 },
        allowFunctionIds: { type: 'array', description: 'Function ids to allow (from core.accessAssistant.getContext).', items: { type: 'string' } },
        blockFunctionIds: { type: 'array', description: 'Function ids to stop allowing (from core.accessAssistant.getContext).', items: { type: 'string' } },
      },
      required: ['pageKey', 'entityKind', 'entityKey'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    run: async (args, { dispatch }) => {
      const query = {
        pageKey: String(args.pageKey),
        entityKind: String(args.entityKind),
        entityKey: String(args.entityKey),
      };
      const current = await dispatch({ method: 'GET', path: '/api/access-assistant/context', query });
      if (current.statusCode >= 300) return current;
      const allowedByFunctionId: Record<string, boolean> = {};
      for (const surface of (current.body as AccessAssistantContext | null)?.surfaces ?? []) {
        for (const fn of surface.functions ?? []) {
          if (fn.id) allowedByFunctionId[fn.id] = Boolean(fn.allowed);
        }
      }
      for (const id of strList(args.allowFunctionIds)) allowedByFunctionId[id] = true;
      for (const id of strList(args.blockFunctionIds)) allowedByFunctionId[id] = false;
      return dispatch({
        method: 'PUT',
        path: '/api/access-assistant/context',
        query: { pageKey: query.pageKey },
        body: { entityKind: query.entityKind, entityKey: query.entityKey, allowedByFunctionId },
      });
    },
  }),
];
