import type { DispatchResponse, OperationDefinition, OperationRunContext } from '../services/api-catalog/operationRegistry';
import { coreOperation } from '../services/api-catalog/coreOperation';

/**
 * #321 Phase 2 — description contract of the builder routes left after wave 4: workflow design
 * (workflows.routes.ts: create, duplicate, revisions, binding repair, instance migration), workflow
 * proof (workflow-proof.routes.ts) and the whole-document writes of the platform layout
 * (platform.routes.ts: portals, navigations, mounts, shells, page modules, shell rules, route
 * bindings, cultures, experience manifest).
 *
 * Builder and settings-class: every change is `sensitive`. The platform layout updates merge the
 * fields sent with the stored row (platformCrud.service.ts), so a partial call cannot clear data;
 * only plain fields are exposed, never the nested auth / nav / experience JSON. Whole-document
 * replaces (a portal with its pages, a navigation tree, the experience manifest) stay with their
 * editors and are marked chat-excluded. Culture changes read the stored config and write it back
 * with one field changed.
 */

type Args = Record<string, unknown>;

const enc = (value: unknown) => encodeURIComponent(String(value));

const object = (
  properties: OperationDefinition['input']['properties'],
  required: readonly string[] = [],
): OperationDefinition['input'] => ({
  type: 'object',
  properties,
  ...(required.length > 0 ? { required } : {}),
  additionalProperties: false,
});

const pick = (args: Args, names: readonly string[]): Args => Object.fromEntries(
  names.filter((name) => args[name] !== undefined).map((name) => [name, args[name]]),
);

// ── Workflows ─────────────────────────────────────────────────────────────────────────────────

const definitionId = { type: 'integer', description: 'Workflow id (from core.workflows.list).', minimum: 1 } as const;
const revisionId = {
  type: 'integer',
  description: 'Workflow revision id (from core.workflows.revisions or core.workflowRevisions.get).',
  minimum: 1,
} as const;
const revisionInput = object({ revisionId }, ['revisionId']);
const revisionRoute = { method: 'GET', path: '/api/workflows/revisions/:revisionId' } as const;
const migrationInput = object({
  fromRevisionId: { type: 'integer', description: 'Revision id the runs are on now (from core.workflows.revisions).', minimum: 1 },
  toRevisionId: { type: 'integer', description: 'Revision id to move the runs to, usually the newest published one (from core.workflows.revisions).', minimum: 1 },
}, ['fromRevisionId', 'toRevisionId']);

/** Reads the revision, then posts `action` with the state version it just read (optimistic locking). */
const withRevisionVersion = (action: string) => async (
  args: Args,
  { dispatch }: OperationRunContext,
): Promise<DispatchResponse> => {
  const path = `/api/workflows/revisions/${enc(args.revisionId)}`;
  const read = await dispatch({ method: 'GET', path });
  if (read.statusCode >= 300) return read;
  const stateVersion = (read.body as { revision?: { stateVersion?: number } } | null)?.revision?.stateVersion;
  if (typeof stateVersion !== 'number') return { statusCode: 404, body: { error: 'Workflow revision not found.' } };
  return dispatch({ method: 'POST', path: `${path}/${action}`, body: { expectedRevisionStateVersion: stateVersion } });
};

type ProjectionBody = { projection?: { definition?: { scopeKey?: string }; draftVersion?: number } };

const WORKFLOW_OPERATIONS: OperationDefinition[] = [
  coreOperation('core.workflowProof.get', {
    routes: [{ method: 'GET', path: '/api/workflow-proof/instances/:instanceId' }],
    summary: 'Reads the proof of a workflow run: its ordered, typed trace of what happened, who did it and when.',
    purpose: 'Audit or explain a run step by step ("why did this request go to finance"). For the current state of a run use core.workflowRuns.inspect.',
    input: object({
      instanceId: { type: 'integer', description: 'Workflow run id (from core.workflowRuns.list).', minimum: 1 },
    }, ['instanceId']),
    output: {
      fields: [
        { name: 'entries', description: 'Proof entries in order.' },
        { name: 'entries[].sequenceNumber', description: 'Position of the entry in the run.' },
        { name: 'entries[].traceType', description: 'What happened, such as a node started, completed or a transition taken.' },
        { name: 'entries[].occurredAt', description: 'When it happened (ISO date-time, UTC).' },
        { name: 'entries[].actorType', description: 'Who acted: a user, the system or an external caller.' },
        { name: 'entries[].actorId', description: 'User id of the actor, when a user acted.' },
        { name: 'entries[].nodeInstanceId', description: 'Step of the run the entry belongs to, if any.' },
        { name: 'entries[].coreEvidence', description: 'The facts recorded for this entry.' },
        { name: 'entries[].diagnosticStatus', description: 'Whether extra diagnostic data was recorded (PRESENT or NOT_RECORDED).' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.workflowRevisions.get', {
    routes: [revisionRoute],
    summary: 'Reads one published revision of a workflow with its publication and binding status.',
    purpose: 'Check whether a revision is live and whether its trigger binding is active or failed. To list revisions use core.workflows.revisions.',
    input: revisionInput,
    output: {
      fields: [
        { name: 'revision.id', description: 'Revision id.' },
        { name: 'revision.workflowDefinitionId', description: 'Workflow id the revision belongs to.' },
        { name: 'revision.revisionNumber', description: 'Revision number within the workflow (1, 2, ...).' },
        { name: 'revision.publicationStatus', description: 'Publication status, such as published or superseded.' },
        { name: 'revision.bindingStatus', description: 'Trigger binding status, such as active or failed.' },
        { name: 'revision.stateVersion', description: 'Version used for optimistic locking.' },
        { name: 'revision.publishedAt', description: 'When it was published (ISO date-time, UTC).' },
        { name: 'revision.definitionJson', description: 'The published workflow model (JSON text).' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.workflowRevisions.retryBindingActivation', {
    routes: [revisionRoute, { method: 'POST', path: '/api/workflows/revisions/:revisionId/retry-binding-activation' }],
    summary: 'Retries turning on the trigger binding of a published revision whose activation failed (admins).',
    purpose: 'Fix a published workflow that does not start because its binding activation failed. If the binding is active but drifted, use core.workflowRevisions.reconcileBinding.',
    input: revisionInput,
    risk: 'sensitive',
    run: withRevisionVersion('retry-binding-activation'),
  }),
  coreOperation('core.workflowRevisions.reconcileBinding', {
    routes: [revisionRoute, { method: 'POST', path: '/api/workflows/revisions/:revisionId/reconcile-binding' }],
    summary: 'Repairs the trigger binding of a published revision so it matches the revision again (admins).',
    purpose: 'Fix a binding that drifted from its revision. If activation failed outright, use core.workflowRevisions.retryBindingActivation.',
    input: revisionInput,
    risk: 'sensitive',
    run: withRevisionVersion('reconcile-binding'),
  }),
  coreOperation('core.workflowRevisions.migrationImpact', {
    routes: [{ method: 'POST', path: '/api/workflows/revisions/migrate-instances/impact' }],
    summary: 'Checks which unfinished runs on one revision can be moved safely to another revision, without moving them.',
    purpose: 'Check before core.workflowRevisions.migrateInstances; nothing changes.',
    input: migrationInput,
    risk: 'write',
    tags: ['idempotent'],
  }),
  coreOperation('core.workflowRevisions.migrateInstances', {
    routes: [{ method: 'POST', path: '/api/workflows/revisions/migrate-instances' }],
    summary: 'Moves the unfinished runs that can be moved safely from one revision of a workflow to another (admins).',
    purpose: 'Put running requests on the newly published version. Runs that cannot move safely stay where they are; check core.workflowRevisions.migrationImpact first.',
    input: migrationInput,
    risk: 'sensitive',
  }),
  coreOperation('core.workflowDesign.create', {
    routes: [{ method: 'POST', path: '/api/workflows/definitions' }],
    summary: 'Creates a new, empty workflow draft with a key and a name (admins).',
    purpose: 'Start a new workflow; its steps are then added from chat with core.workflowDesign.applyDraftOperations (read core.workflowDesign.authoringGuide first) or drawn in the workflow designer. To start from an existing workflow use core.workflowDesign.duplicate.',
    input: object({
      key: { type: 'string', description: 'Unique workflow key, lowercase Latin letters, numbers and dashes.', minLength: 1, maxLength: 200 },
      name: { type: 'string', description: 'Display name; defaults to the key.', maxLength: 200 },
      scopeKey: { type: 'string', description: 'Scope the workflow belongs to; defaults to global.', maxLength: 200 },
    }, ['key']),
    risk: 'sensitive',
  }),
  coreOperation('core.workflowDesign.duplicate', {
    routes: [
      { method: 'GET', path: '/api/workflows/definitions/:definitionId/projection' },
      { method: 'POST', path: '/api/workflows/duplicate' },
    ],
    summary: 'Copies the current draft of a workflow into a new workflow with a new key (admins).',
    purpose: 'Start a new workflow from an existing one, such as a purchase workflow from the leave workflow. For an empty workflow use core.workflowDesign.create.',
    input: object({
      definitionId,
      key: { type: 'string', description: 'Key of the new workflow, lowercase Latin letters, numbers and dashes.', minLength: 1, maxLength: 200 },
      name: { type: 'string', description: 'Display name of the new workflow; defaults to the source name.', maxLength: 200 },
      scopeKey: { type: 'string', description: 'Scope of the new workflow; defaults to the scope of the source.', maxLength: 200 },
    }, ['definitionId', 'key']),
    risk: 'sensitive',
    run: async (args, { dispatch }) => {
      const read = await dispatch({ method: 'GET', path: `/api/workflows/definitions/${enc(args.definitionId)}/projection` });
      if (read.statusCode >= 300) return read;
      const projection = (read.body as ProjectionBody | null)?.projection;
      if (typeof projection?.draftVersion !== 'number') return { statusCode: 404, body: { error: 'Workflow not found.' } };
      return dispatch({
        method: 'POST',
        path: '/api/workflows/duplicate',
        body: {
          source: { type: 'DRAFT', workflowDefinitionId: Number(args.definitionId), expectedDraftVersion: projection.draftVersion },
          target: {
            scopeKey: typeof args.scopeKey === 'string' && args.scopeKey ? args.scopeKey : projection.definition?.scopeKey ?? 'global',
            key: args.key,
            ...(typeof args.name === 'string' && args.name ? { name: args.name } : {}),
          },
        },
      });
    },
  }),
];

// ── Platform layout ───────────────────────────────────────────────────────────────────────────

const mountId = { type: 'string', description: 'Mount id (from core.platform.listMounts).', minLength: 1, maxLength: 200 } as const;
const shellKey = { type: 'string', description: 'Shell key (from core.platform.listShells).', minLength: 1, maxLength: 200 } as const;
const pageKey = { type: 'string', description: 'Page key (from core.platform.listPageModules).', minLength: 1, maxLength: 200 } as const;
const enabled = { type: 'boolean', description: 'Whether it is on; defaults to true on create.' } as const;
const pathPrefix = { type: 'string', description: 'URL path prefix, starting with / and not ending with /, such as /hr.', minLength: 1, maxLength: 300 } as const;
const routePattern = { type: 'string', description: 'URL pattern inside the mount, without a leading slash, such as leave/:id.', maxLength: 300 } as const;
const loaderRef = {
  type: 'string',
  description: 'Where the page loads from: a designer page folder/name pinned to a version such as hr/leave-list@v3, a core page key, or a package page reference.',
  minLength: 1,
  maxLength: 300,
} as const;
const loaderKind = {
  type: 'string',
  description: 'Kind of page: designer (made in the page designer), core (built into the platform) or package (from an installed package).',
  enum: ['designer', 'core', 'package'],
} as const;
const priority = { type: 'integer', description: 'Higher wins when several rules match the same path; defaults to 0.', minimum: -1000, maximum: 1000 } as const;
const numericId = (description: string) => ({ type: 'integer', description, minimum: 1 }) as const;

type CulturesBody = { packs?: unknown[]; enabledCulturePackIds?: string[]; defaultCultureId?: string };

/** Reads the culture config, applies `change`, and writes the whole config back. */
const withCultures = (change: (config: Required<CulturesBody>, args: Args) => Required<CulturesBody>) => async (
  args: Args,
  { dispatch }: OperationRunContext,
): Promise<DispatchResponse> => {
  const read = await dispatch({ method: 'GET', path: '/api/platform/cultures' });
  if (read.statusCode >= 300) return read;
  const body = (read.body ?? {}) as CulturesBody;
  if (!Array.isArray(body.packs) || !Array.isArray(body.enabledCulturePackIds) || typeof body.defaultCultureId !== 'string') {
    return { statusCode: 500, body: { error: 'Could not read the culture settings.' } };
  }
  const next = change({ packs: body.packs, enabledCulturePackIds: body.enabledCulturePackIds, defaultCultureId: body.defaultCultureId }, args);
  return dispatch({ method: 'PUT', path: '/api/platform/cultures', body: next });
};

const culturesRoutes = [
  { method: 'GET', path: '/api/platform/cultures' },
  { method: 'PUT', path: '/api/platform/cultures' },
] as const;

const cultureId = { type: 'string', description: 'Culture id such as us, ir or iq (from core.platform.cultures).', minLength: 1, maxLength: 64 } as const;

const PLATFORM_LAYOUT_OPERATIONS: OperationDefinition[] = [
  coreOperation('core.platformLayout.experienceManifest', {
    routes: [{ method: 'GET', path: '/api/platform/experience/manifest' }],
    summary: 'Reads the experience manifest: every portal with its shell, menus and pages in one document.',
    purpose: 'Get the whole picture of the portals at once. For one kind of item use core.platform.listMounts, core.platform.listPageModules or core.platform.listNavigations.',
    input: object({
      id: { type: 'string', description: 'Manifest id; leave empty for the default manifest.', maxLength: 200 },
    }),
    output: {
      fields: [
        { name: 'manifest.id', description: 'Manifest id.' },
        { name: 'manifest.cultureId', description: 'Culture the manifest is written for.' },
        { name: 'manifest.portals', description: 'Portals: segment, name, shellKey, enabled, navigations and pages.' },
        { name: 'manifest.portals[].pages', description: 'Pages of the portal: path, pageKey, label and loaderRef.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),

  // Portals and navigation menus: create empty ones; their content is edited in the editors.
  coreOperation('core.platformLayout.createPortal', {
    routes: [{ method: 'POST', path: '/api/platform/portals' }],
    summary: 'Creates a new, empty portal with a URL segment and a name.',
    purpose: 'Open a new portal such as a customer portal; then add pages with core.platform.addPageToPortalMenu. To copy an existing portal use core.platform.duplicatePortal.',
    input: object({
      segment: { type: 'string', description: 'URL segment of the new portal, lowercase Latin letters, numbers and dashes.', minLength: 1, maxLength: 64 },
      name: { type: 'string', description: 'Display name of the portal.', minLength: 1, maxLength: 200 },
      enabled: { type: 'boolean', description: 'Whether the portal is open to visitors; defaults to true.' },
    }, ['segment', 'name']),
    risk: 'sensitive',
    run: async (args, { dispatch }) => dispatch({
      method: 'POST',
      path: '/api/platform/portals',
      body: {
        segment: args.segment,
        name: args.name,
        shellKey: args.segment,
        enabled: args.enabled !== false,
        pages: [],
      },
    }),
  }),
  coreOperation('core.platformLayout.createNavigation', {
    routes: [{ method: 'POST', path: '/api/platform/navigations' }],
    summary: 'Creates a new, empty navigation menu for a portal.',
    purpose: 'Add another menu to a portal; its items are then arranged in the navigation editor.',
    input: object({
      id: { type: 'string', description: 'Navigation id, lowercase Latin letters, numbers, dash, dot and underscore.', minLength: 1, maxLength: 200 },
      portalSegment: { type: 'string', description: 'URL segment of the portal the menu belongs to (from core.platformLayout.experienceManifest).', minLength: 1, maxLength: 64 },
    }, ['id', 'portalSegment']),
    risk: 'sensitive',
    run: async (args, { dispatch }) => dispatch({
      method: 'POST',
      path: '/api/platform/navigations',
      body: { id: args.id, portalSegment: args.portalSegment, groups: [] },
    }),
  }),

  // Mounts.
  coreOperation('core.platformLayout.createMount', {
    routes: [{ method: 'POST', path: '/api/platform/mounts' }],
    summary: 'Creates a mount: an app area served under a URL path prefix with a default route.',
    purpose: 'Add a new area to the app, such as /hr. To change an existing one use core.platformLayout.updateMount.',
    input: object({
      id: { type: 'string', description: 'Unique mount id.', minLength: 1, maxLength: 200 },
      name: { type: 'string', description: 'Display name.', minLength: 1, maxLength: 200 },
      pathPrefix,
      defaultRoute: { type: 'string', description: 'Route opened when a visitor lands on the prefix, such as home.', minLength: 1, maxLength: 300 },
      enabled,
    }, ['id', 'name', 'pathPrefix', 'defaultRoute']),
    risk: 'sensitive',
  }),
  coreOperation('core.platformLayout.updateMount', {
    routes: [{ method: 'PUT', path: '/api/platform/mounts/:id' }],
    summary: 'Changes the name, path prefix, default route or on/off state of a mount; fields left out keep their value.',
    purpose: 'Rename, move, or turn an app area on or off.',
    input: object({
      id: mountId,
      name: { type: 'string', description: 'New display name.', maxLength: 200 },
      pathPrefix: { ...pathPrefix, description: 'New URL path prefix, starting with / and not ending with /.' },
      defaultRoute: { type: 'string', description: 'New default route.', maxLength: 300 },
      enabled: { type: 'boolean', description: 'Turn the mount on (true) or off (false).' },
    }, ['id']),
    risk: 'sensitive',
  }),

  // Shells.
  coreOperation('core.platformLayout.updateShell', {
    routes: [{ method: 'PUT', path: '/api/platform/shells/:shellKey' }],
    summary: 'Changes the name, menu or on/off state of a shell (page frame); fields left out keep their value.',
    purpose: 'Rename a page frame, switch which navigation menu it shows, or turn it off. The layout itself is edited in the shell designer.',
    input: object({
      shellKey,
      name: { type: 'string', description: 'New display name.', maxLength: 200 },
      navigationRef: { type: 'string', description: 'Navigation id the shell shows (from core.platform.listNavigations).', maxLength: 200 },
      enabled: { type: 'boolean', description: 'Turn the shell on (true) or off (false).' },
    }, ['shellKey']),
    risk: 'sensitive',
    run: async (args, { dispatch }) => dispatch({
      method: 'PUT',
      path: `/api/platform/shells/${enc(args.shellKey)}`,
      body: pick(args, ['name', 'navigationRef', 'enabled']),
    }),
  }),

  // Page modules.
  coreOperation('core.platformLayout.createPageModule', {
    routes: [{ method: 'POST', path: '/api/platform/page-modules' }],
    summary: 'Registers a page module: a routable page with its key, title and where it loads from.',
    purpose: 'Make a published designer page routable so a route binding or a menu can open it.',
    input: object({
      pageKey: { type: 'string', description: 'Unique page key, one lowercase slug without slashes.', minLength: 1, maxLength: 200 },
      title: { type: 'string', description: 'Page title.', minLength: 1, maxLength: 200 },
      loaderKind,
      loaderRef,
      enabled,
    }, ['pageKey', 'title', 'loaderKind', 'loaderRef']),
    risk: 'sensitive',
  }),
  coreOperation('core.platformLayout.updatePageModule', {
    routes: [{ method: 'PUT', path: '/api/platform/page-modules/:pageKey' }],
    summary: 'Changes the title, version pin (loaderRef) or on/off state of a page module; fields left out keep their value.',
    purpose: 'Pin a page to a newly published version (for example from @v2 to @v3), rename it, or turn it off.',
    input: object({
      pageKey,
      title: { type: 'string', description: 'New page title.', maxLength: 200 },
      loaderRef: { ...loaderRef, description: 'New load reference, such as hr/leave-list@v3 to pin version 3.' },
      enabled: { type: 'boolean', description: 'Turn the page on (true) or off (false).' },
    }, ['pageKey']),
    risk: 'sensitive',
  }),

  // Shell rules.
  coreOperation('core.platformLayout.createShellRule', {
    routes: [{ method: 'POST', path: '/api/platform/shell-rules' }],
    summary: 'Creates a shell rule so pages under a path prefix of a mount open in a given shell.',
    purpose: 'Give part of an area its own page frame, such as a full-screen frame for /hr/kiosk.',
    input: object({
      mountId,
      pathPrefix,
      shellKey,
      priority,
      enabled,
    }, ['mountId', 'pathPrefix', 'shellKey']),
    risk: 'sensitive',
  }),
  coreOperation('core.platformLayout.updateShellRule', {
    routes: [{ method: 'PUT', path: '/api/platform/shell-rules/:id' }],
    summary: 'Changes the path prefix, shell, priority or on/off state of a shell rule; fields left out keep their value.',
    purpose: 'Point a shell rule at another frame or path, or turn it off.',
    input: object({
      id: numericId('Shell rule id (from core.platform.listShellRules).'),
      pathPrefix: { ...pathPrefix, description: 'New URL path prefix, starting with / and not ending with /.' },
      shellKey: { type: 'string', description: 'New shell key (from core.platform.listShells).', maxLength: 200 },
      priority,
      enabled: { type: 'boolean', description: 'Turn the rule on (true) or off (false).' },
    }, ['id']),
    risk: 'sensitive',
  }),

  // Route bindings.
  coreOperation('core.platformLayout.createRouteBinding', {
    routes: [{ method: 'POST', path: '/api/platform/route-bindings' }],
    summary: 'Creates a route binding so a URL pattern of a mount opens a page.',
    purpose: 'Give a page its address, such as leave/:id in the HR area.',
    input: object({
      mountId,
      routePattern: { ...routePattern, minLength: 1 },
      pageKey,
      enabled,
    }, ['mountId', 'routePattern', 'pageKey']),
    risk: 'sensitive',
  }),
  coreOperation('core.platformLayout.updateRouteBinding', {
    routes: [{ method: 'PUT', path: '/api/platform/route-bindings/:id' }],
    summary: 'Changes the URL pattern, page or on/off state of a route binding; fields left out keep their value.',
    purpose: 'Point a URL at another page, change the address, or turn the binding off. Access rules and menu settings of the binding are edited in its editor.',
    input: object({
      id: numericId('Route binding id (from core.platform.listRouteBindings).'),
      routePattern,
      pageKey: { type: 'string', description: 'New page key (from core.platform.listPageModules).', maxLength: 200 },
      enabled: { type: 'boolean', description: 'Turn the binding on (true) or off (false).' },
    }, ['id']),
    risk: 'sensitive',
    run: async (args, { dispatch }) => dispatch({
      method: 'PUT',
      path: `/api/platform/route-bindings/${enc(args.id)}`,
      body: pick(args, ['routePattern', 'pageKey', 'enabled']),
    }),
  }),

  // Cultures.
  coreOperation('core.platformLayout.setDefaultCulture', {
    routes: culturesRoutes,
    summary: 'Sets the default culture (language and calendar) of the app.',
    purpose: 'Change which language visitors get first. The culture must already be enabled; see core.platformLayout.setCultureEnabled.',
    input: object({ cultureId }, ['cultureId']),
    risk: 'sensitive',
    run: withCultures((config, args) => ({ ...config, defaultCultureId: String(args.cultureId) })),
  }),
  coreOperation('core.platformLayout.setCultureEnabled', {
    routes: culturesRoutes,
    summary: 'Turns one culture (language and calendar) on or off for the whole app.',
    purpose: 'Offer or stop offering a language. The default culture cannot be turned off; change it first with core.platformLayout.setDefaultCulture.',
    input: object({
      cultureId,
      enabled: { type: 'boolean', description: 'true to offer the culture, false to stop offering it.' },
    }, ['cultureId', 'enabled']),
    risk: 'sensitive',
    run: withCultures((config, args) => {
      const id = String(args.cultureId);
      const others = config.enabledCulturePackIds.filter((item) => item !== id);
      return { ...config, enabledCulturePackIds: args.enabled === true ? [...others, id] : others };
    }),
  }),
];

export const LAYOUT_WORKFLOW_BUILDER_OPERATIONS: OperationDefinition[] = [
  ...WORKFLOW_OPERATIONS,
  ...PLATFORM_LAYOUT_OPERATIONS,
];
