import type { OperationDefinition } from '../services/api-catalog/operationRegistry';
import { coreOperation, NO_INPUT } from '../services/api-catalog/coreOperation';
import { WEB_FONT_SCRIPTS } from '../../shared/api/contracts/platform/webFonts';
import type { OperationInputSchema, OperationJsonSchemaProperty } from '../../shared/api/contracts/api-catalog/types';

/**
 * #581 — Phase 2 wave 4 (specs/api-catalog/phase-2/wave-4-tasks.md): description contract of the platform
 * layout admin (platform.routes.ts, platformWebFonts.routes.ts), cache.routes.ts, pwa.routes.ts, the workflow
 * secret references (workflows.routes.ts) and workflow-business-hours-calendar.routes.ts.
 *
 * Settings-class: a change here touches every user, so writes are `sensitive`. Reads and deletes are
 * described; whole-document writes (a shell layout, a navigation tree, a mount, a route binding) are left
 * for their editors (the wave-4 test pins them).
 */

type IdSchema = Omit<OperationJsonSchemaProperty, 'description'>;

const byId = (
  name: string,
  description: string,
  schema: IdSchema = { type: 'string', minLength: 1, maxLength: 200 },
): OperationInputSchema => ({
  type: 'object',
  properties: { [name]: { ...schema, description } },
  required: [name],
  additionalProperties: false,
});

const numericId: IdSchema = { type: 'integer', minimum: 1 };

const read = (
  id: string,
  path: string,
  summary: string,
  purpose: string,
  input: OperationDefinition['input'] = NO_INPUT,
): OperationDefinition => coreOperation(id, {
  routes: [{ method: 'GET', path }],
  summary,
  purpose,
  input,
  risk: 'read',
  tags: ['idempotent'],
});

const remove = (
  id: string,
  path: string,
  summary: string,
  purpose: string,
  input: OperationDefinition['input'],
): OperationDefinition => coreOperation(id, {
  routes: [{ method: 'DELETE', path }],
  summary,
  purpose,
  input,
  risk: 'sensitive',
  tags: ['destructive'],
});

export const PLATFORM_ADMIN_OPERATIONS: OperationDefinition[] = [
  // Portals.
  coreOperation('core.platform.duplicatePortal', {
    routes: [{ method: 'POST', path: '/api/platform/portals/:segment/duplicate' }],
    summary: 'Copies a portal (its shell, menu and pages) under a new URL segment and name.',
    purpose: 'Start a new portal from an existing one, such as a staff portal from the public one.',
    input: {
      type: 'object',
      properties: {
        segment: { type: 'string', description: 'URL segment of the portal to copy.', minLength: 1, maxLength: 64 },
        targetSegment: { type: 'string', description: 'URL segment of the new portal, lowercase.', minLength: 1, maxLength: 64 },
        targetName: { type: 'string', description: 'Display name of the new portal.', minLength: 1, maxLength: 200 },
      },
      required: ['segment', 'targetSegment', 'targetName'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    run: async (args, { dispatch }) => dispatch({
      method: 'POST',
      path: `/api/platform/portals/${encodeURIComponent(String(args.segment))}/duplicate`,
      body: { segment: args.targetSegment, name: args.targetName },
    }),
  }),
  coreOperation('core.platform.addPageToPortalMenu', {
    routes: [{ method: 'POST', path: '/api/platform/portals/:segment/pages/menu' }],
    summary: 'Adds a published designer page to a portal menu.',
    purpose: 'Make a page reachable from the portal navigation.',
    input: {
      type: 'object',
      properties: {
        segment: { type: 'string', description: 'URL segment of the portal.', minLength: 1, maxLength: 64 },
        pageKey: { type: 'string', description: 'Page key (from core.platform.listPageModules).', minLength: 1, maxLength: 200 },
        navLabel: { type: 'string', description: 'Menu label.', minLength: 1, maxLength: 200 },
        path: { type: 'string', description: 'Route path inside the portal; defaults to the page key.', maxLength: 300 },
        loaderRef: { type: 'string', description: 'Pinned page version such as my-page@v2; defaults to the latest.', maxLength: 300 },
      },
      required: ['segment', 'pageKey', 'navLabel'],
      additionalProperties: false,
    },
    risk: 'sensitive',
  }),
  remove('core.platform.deletePortal', '/api/platform/portals/:segment',
    'Deletes a portal and its menu.', 'Retire a portal nobody uses.',
    byId('segment', 'URL segment of the portal.')),

  // Navigation manifests.
  read('core.platform.listNavigations', '/api/platform/navigations',
    'Lists the navigation menus (manifests), optionally of one portal.', 'Answer which menus exist and where they are used.', {
      type: 'object',
      properties: { portalSegment: { type: 'string', description: 'Only menus of this portal.', maxLength: 64 } },
      additionalProperties: false,
    }),
  read('core.platform.getNavigation', '/api/platform/navigations/:id',
    'Reads one navigation menu with its items.', 'See what a menu contains.',
    byId('id', 'Navigation id (from core.platform.listNavigations).')),
  coreOperation('core.platform.renameNavigation', {
    routes: [{ method: 'POST', path: '/api/platform/navigations/:id/rename' }],
    summary: 'Renames a navigation menu (changes its id).',
    purpose: 'Give a menu a clearer id; portals that use it follow the rename.',
    input: {
      type: 'object',
      properties: {
        currentId: { type: 'string', description: 'Current navigation id.', minLength: 1, maxLength: 200 },
        newId: { type: 'string', description: 'New navigation id.', minLength: 1, maxLength: 200 },
      },
      required: ['currentId', 'newId'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    run: async (args, { dispatch }) => dispatch({
      method: 'POST',
      path: `/api/platform/navigations/${encodeURIComponent(String(args.currentId))}/rename`,
      body: { id: args.newId },
    }),
  }),
  remove('core.platform.deleteNavigation', '/api/platform/navigations/:id',
    'Deletes a navigation menu.', 'Remove a menu no portal uses.',
    byId('id', 'Navigation id (from core.platform.listNavigations).')),

  // Mounts.
  read('core.platform.listMounts', '/api/platform/mounts',
    'Lists the mounts: where each app area is mounted in which portal.', 'Answer which areas a portal shows.'),
  read('core.platform.getMount', '/api/platform/mounts/:id',
    'Reads one mount.', 'See how one area is mounted.',
    byId('id', 'Mount id (from core.platform.listMounts).')),
  remove('core.platform.deleteMount', '/api/platform/mounts/:id',
    'Deletes a mount.', 'Take an area out of a portal.',
    byId('id', 'Mount id (from core.platform.listMounts).')),

  // Shells.
  read('core.platform.listShells', '/api/platform/shells',
    'Lists the shells (page frames: header, sidebar, footer).', 'Answer which shells exist.'),
  read('core.platform.getShell', '/api/platform/shells/:shellKey',
    'Reads one shell.', 'See how one page frame is set up.',
    byId('shellKey', 'Shell key (from core.platform.listShells).')),
  remove('core.platform.deleteShell', '/api/platform/shells/:shellKey',
    'Deletes a shell.', 'Remove a page frame nobody uses.',
    byId('shellKey', 'Shell key (from core.platform.listShells).')),

  // Page modules.
  read('core.platform.listPageModules', '/api/platform/page-modules',
    'Lists the page modules: every routable page with its key and version pin.', 'Answer which pages exist and which version is live.'),
  read('core.platform.getPageModule', '/api/platform/page-modules/:pageKey',
    'Reads one page module.', 'See where a page loads from and which version is pinned.',
    byId('pageKey', 'Page key (from core.platform.listPageModules).')),
  remove('core.platform.deletePageModule', '/api/platform/page-modules/:pageKey',
    'Deletes a page module.', 'Remove a page from routing.',
    byId('pageKey', 'Page key (from core.platform.listPageModules).')),

  // Shell rules.
  read('core.platform.listShellRules', '/api/platform/shell-rules',
    'Lists the shell rules: which shell a route or audience gets.', 'Answer why a page shows a given frame.'),
  read('core.platform.getShellRule', '/api/platform/shell-rules/:id',
    'Reads one shell rule.', 'See one shell rule in full.',
    byId('id', 'Shell rule id (from core.platform.listShellRules).', numericId)),
  remove('core.platform.deleteShellRule', '/api/platform/shell-rules/:id',
    'Deletes a shell rule.', 'Stop a route from getting a special frame.',
    byId('id', 'Shell rule id (from core.platform.listShellRules).', numericId)),

  // Route bindings.
  read('core.platform.listRouteBindings', '/api/platform/route-bindings',
    'Lists the route bindings: which page answers which URL.', 'Answer which page a URL opens.'),
  read('core.platform.getRouteBinding', '/api/platform/route-bindings/:id',
    'Reads one route binding.', 'See one URL binding in full.',
    byId('id', 'Route binding id (from core.platform.listRouteBindings).', numericId)),
  remove('core.platform.deleteRouteBinding', '/api/platform/route-bindings/:id',
    'Deletes a route binding.', 'Free a URL.',
    byId('id', 'Route binding id (from core.platform.listRouteBindings).', numericId)),

  // Cultures and web fonts.
  read('core.platform.cultures', '/api/platform/cultures',
    'Lists the cultures (languages, calendars, directions) and which one is the default.', 'Answer which languages the app offers.'),
  read('core.platform.listWebFonts', '/api/platform/web-fonts',
    'Lists the uploaded web fonts with their script (en, fa or ar) and license.', 'Answer which fonts are installed.'),
  coreOperation('core.platform.setWebFontScript', {
    routes: [{ method: 'PUT', path: '/api/platform/web-fonts/:fontId/script' }],
    summary: 'Sets which script (English, Persian or Arabic) a web font is used for.',
    purpose: 'Use an uploaded font for Persian or Arabic text.',
    input: {
      type: 'object',
      properties: {
        fontId: { type: 'string', description: 'Font id (from core.platform.listWebFonts).', minLength: 1, maxLength: 200 },
        script: { type: 'string', description: 'en, fa or ar.', enum: WEB_FONT_SCRIPTS },
      },
      required: ['fontId', 'script'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    tags: ['idempotent'],
  }),
  remove('core.platform.deleteWebFont', '/api/platform/web-fonts/:fontId',
    'Deletes an uploaded web font.', 'Remove a font that is no longer used.',
    byId('fontId', 'Font id (from core.platform.listWebFonts).')),

  // PWA.
  remove('core.pwa.deleteIcon', '/api/pwa/icons/:slot',
    'Removes an uploaded app icon (PWA); the default icon is used again.', 'Reset the installed-app icon.', {
      type: 'object',
      properties: { slot: { type: 'string', description: 'Icon size slot.', enum: ['32', '192', '512', 'maskable'] } },
      required: ['slot'],
      additionalProperties: false,
    }),

  // Cache.
  read('core.cache.settings', '/api/cache/settings',
    'Reads the cache settings: on or off, memory or Redis, default lifetime (password hidden).', 'Answer how caching is set up.'),
  read('core.cache.status', '/api/cache/status',
    'Shows whether the cache is connected, its driver, key count and last error.', 'Answer "is Redis up", "how many keys are cached".'),
  read('core.cache.entries', '/api/cache',
    'Lists cached keys with type, size and hit count (at most 500).', 'Find which data is cached and how big it is.', {
      type: 'object',
      properties: {
        cacheType: { type: 'string', description: 'Only keys of this type (text match).', maxLength: 100 },
        sortBy: { type: 'string', description: 'Sort column.', enum: ['cacheKey', 'sizeBytes', 'hitCount', 'createdAt'] },
        sortDir: { type: 'string', description: 'Sort direction.', enum: ['asc', 'desc'] },
        limit: { type: 'integer', description: 'Rows to return (default 500).', minimum: 1, maximum: 500 },
      },
      additionalProperties: false,
    }),
  coreOperation('core.cache.clear', {
    routes: [{ method: 'DELETE', path: '/api/cache' }],
    summary: 'Evicts every cached entry; the app rebuilds them on demand.',
    purpose: 'Fix stale data everywhere at once.',
    input: NO_INPUT,
    risk: 'sensitive',
    tags: ['destructive'],
  }),
  remove('core.cache.evict', '/api/cache/:key',
    'Evicts one cached key.', 'Fix one stale value without clearing the whole cache.',
    byId('key', 'Cache key (from core.cache.entries).', { type: 'string', minLength: 1, maxLength: 500 })),

  // Workflow secret references and business hours.
  read('core.workflowSecrets.list', '/api/workflows/secret-references',
    'Lists the named secrets workflows may use (names and labels only, never values).', 'Answer which secrets workflows can reference.'),
  coreOperation('core.workflowSecrets.delete', {
    routes: [{ method: 'POST', path: '/api/workflows/secret-references/:id/delete' }],
    summary: 'Deletes a workflow secret reference and its stored value.',
    purpose: 'Retire a secret no workflow uses.',
    input: byId('id', 'Secret reference id (from core.workflowSecrets.list).', numericId),
    risk: 'sensitive',
    tags: ['destructive'],
  }),
  read('core.businessHours.get', '/api/workflow-business-hours-calendar',
    'Reads the business hours calendar: working days, hours (UTC) and holidays.', 'Answer "which days count as working days" for workflow deadlines.'),
  coreOperation('core.businessHours.set', {
    routes: [{ method: 'PUT', path: '/api/workflow-business-hours-calendar' }],
    summary: 'Replaces the business hours calendar workflow deadlines are counted in.',
    purpose: 'Change working days, hours or holidays for every workflow.',
    input: {
      type: 'object',
      properties: {
        workingDays: {
          type: 'array',
          description: 'Working days, 0 = Sunday to 6 = Saturday.',
          items: { type: 'integer' },
        },
        startTime: { type: 'string', description: 'Start of the working day, HH:MM UTC, e.g. 09:00.', minLength: 5, maxLength: 5 },
        endTime: { type: 'string', description: 'End of the working day, HH:MM UTC, e.g. 17:00.', minLength: 5, maxLength: 5 },
        holidays: {
          type: 'array',
          description: 'Holiday dates, YYYY-MM-DD. Send the whole list: it replaces the old one.',
          items: { type: 'string' },
        },
      },
      required: ['workingDays', 'startTime', 'endTime', 'holidays'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    tags: ['idempotent'],
  }),
];
