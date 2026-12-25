import type { OperationDefinition } from '../services/api-catalog/operationRegistry';
import { STUDIO_BUILDER_AREA_IDS, STUDIO_TOOLS_ITEM_IDS } from '../../shared/api/contracts/studioTools/config';
import { coreOperation, NO_INPUT } from '../services/api-catalog/coreOperation';

/**
 * #321 Phase 2 — description contract of the settings writes (settings.routes.ts, settings-attributes.routes.ts,
 * routeLoading.routes.ts, the feedback config of feedback.routes.ts), appearance.routes.ts,
 * appearance-presets.routes.ts, the retention destination test (retention.routes.ts) and the end-user AI assist
 * settings and vocabulary guidance (eua.routes.ts).
 *
 * Settings-class: a change here touches every user, so writes are `sensitive`; personal appearance changes are
 * `write`. Routes whose handler replaces a whole document (performance, route loading, feedback config, EUA
 * settings, attribute edit, vocabulary guidance) read the current value first and change only the fields given.
 * Secrets in the body (security, cache settings), whole-file imports and exports, and the in-form AI helpers are
 * not operations (nonOperationRoutes.ts).
 */

type Args = Record<string, unknown>;

const bodyOf = <T>(response: { body: unknown }): T | null => (response.body ?? null) as T | null;

/** Copies the given arguments (only those that were passed) over a base object. */
const pick = (args: Args, keys: readonly string[]): Args => {
  const out: Args = {};
  for (const key of keys) {
    if (args[key] !== undefined) out[key] = args[key];
  }
  return out;
};

const attributePath = (id: unknown): string => `/api/settings/attributes/${encodeURIComponent(String(id))}`;

const attributeId = { type: 'integer', minimum: 1, description: 'Attribute id (from core.settings.attributes).' } as const;
const userEditPolicy = {
  type: 'string',
  description: 'Whether users may change the value themselves: NONE (never), WHEN_EMPTY (only while empty) or ALWAYS. User attributes only.',
  enum: ['NONE', 'WHEN_EMPTY', 'ALWAYS'],
} as const;
const visibility = {
  type: 'string',
  description: 'Where the value is put in the session context: SERVER (rules only), CLIENT (browser only) or BOTH.',
  enum: ['SERVER', 'CLIENT', 'BOTH'],
} as const;

const ATTRIBUTE_EDIT_KEYS = ['label', 'visibility', 'isRequired', 'isActive', 'userEditPolicy', 'viewOrder', 'minSelections', 'maxSelections'] as const;
const PERFORMANCE_KEYS = [
  'sqlServerMaxMemoryMb', 'edgePoolMax', 'edgePoolMin', 'edgePoolIdleMs', 'edgePoolAcquireMs',
  'mssqlPoolMax', 'mssqlPoolMin', 'mssqlPoolIdleMs', 'optimizeForAdHocWorkloads',
  'memberDirectoryCountCacheTtlMs', 'dashboardWidgetCacheTtlMs', 'serverPerfHeaderDetail',
] as const;
const ROUTE_LOADING_KEYS = ['showLogo', 'logoSize', 'logoGlow', 'logoBreathe', 'stackGapRem'] as const;
const FEEDBACK_POLICY_KEYS = [
  'enabled', 'allowAuthenticated', 'allowAnonymous', 'requireSubject', 'requireTitle', 'allowAttachments',
  'notifyAdminOnNew', 'showOnDashboard', 'showCommentAdd', 'showCommentList', 'allowSubmitterReplies', 'rateLimitPerUserPerHour', 'rateLimitPerIpPerHour',
  'retentionDays',
] as const;
const EUA_SETTING_KEYS = ['piiWarningEnabled', 'piiOptInRequired', 'userRateLimitPerMinute', 'defaultTextModelId', 'defaultVisionModelId'] as const;
const EUA_CAPABILITY_KEYS = [
  'eua.contextMenu', 'eua.autocomplete', 'eua.singleLineAssist', 'eua.diffUndo', 'eua.contextSuggest',
  'eua.structuredExtract', 'eua.voiceFormFill', 'eua.voiceTtsConfirm', 'eua.textToForm', 'eua.sectionScopedFill',
  'eua.imageEditorAi', 'eua.imageOcr', 'eua.imageAltText', 'eua.semanticValidation', 'eua.vocabContextAuthoring',
] as const;

const positiveInt = (description: string) => ({ type: 'integer', minimum: 1, description } as const);

export const SETTINGS_ADMIN_OPERATIONS: OperationDefinition[] = [
  // Node (runtime) settings.
  coreOperation('core.settings.node', {
    routes: [{ method: 'GET', path: '/api/settings/node' }],
    summary: 'Reads this server node\'s runtime settings: node name, capabilities, environment, port, log level, app URL and site-root redirect (admins).',
    purpose: 'Answer "what is the log level", "which URL does the app use" or "where does the site root go".',
    input: NO_INPUT,
    output: {
      fields: [
        { name: 'node.nodeName', description: 'Name of this server node.' },
        { name: 'node.capabilities', description: 'What this node runs (for example web, jobs).' },
        { name: 'node.nodeEnv', description: 'Environment: development or production.' },
        { name: 'node.port', description: 'HTTP port the server listens on.' },
        { name: 'node.logLevel', description: 'Current log level.' },
        { name: 'node.appUrl', description: 'Public URL of the app, if set.' },
        { name: 'node.rootRedirect', description: 'Saved path the site root (/) redirects to; empty when not set.' },
        { name: 'node.rootRedirectSource', description: 'Which source decides the site-root redirect; deploy config wins over this setting.' },
        { name: 'node.rootRedirectActive', description: 'Path the site root redirects to right now, or null.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.settings.updateNode', {
    routes: [{ method: 'PUT', path: '/api/settings/node' }],
    summary: 'Changes this server node\'s name, log level, public app URL or site-root redirect (admins).',
    purpose: 'Turn up logging while chasing a problem, fix the app URL, or send the site root to another page. Fields left out keep their value. Port and hot reload stay in Settings; capabilities change only on the server itself.',
    input: {
      type: 'object',
      properties: {
        nodeName: { type: 'string', description: 'New node name; empty keeps the current one.', maxLength: 100 },
        logLevel: { type: 'string', description: 'Log level, from most to least detail.', enum: ['trace', 'debug', 'info', 'warn', 'error', 'fatal'] },
        appUrl: { type: 'string', description: 'Public URL of the app, such as https://app.example.com.', maxLength: 500 },
        rootRedirect: { type: 'string', description: 'Same-origin path the site root (/) redirects to, such as /portal; an empty string removes the redirect.', maxLength: 500 },
      },
      additionalProperties: false,
    },
    risk: 'sensitive',
    tags: ['idempotent'],
  }),

  // User and role attribute definitions.
  coreOperation('core.settings.createAttribute', {
    routes: [{ method: 'POST', path: '/api/settings/attributes' }],
    summary: 'Defines a new attribute that users or roles can carry, such as department or region (admins).',
    purpose: 'Add a new fact to users or roles that rules, forms and defaults can use. To give a user a value, use the user attribute operations instead.',
    input: {
      type: 'object',
      properties: {
        scope: { type: 'string', description: 'USER for a user attribute, ROLE for a role attribute.', enum: ['USER', 'ROLE'] },
        key: { type: 'string', description: 'Unique key: lowercase letters, numbers, dash, underscore and dot, such as department.', minLength: 1, maxLength: 100 },
        label: { type: 'string', description: 'Display label in English.', maxLength: 200 },
        sourceType: { type: 'string', description: 'BASE_INFO to pick values from a base info list, CUSTOM for a typed value.', enum: ['BASE_INFO', 'CUSTOM'] },
        baseInfoRootId: { type: 'string', description: 'Base info list the values come from (from core.baseInfo.options); required for BASE_INFO.', maxLength: 200 },
        dataType: { type: 'string', description: 'Value type for CUSTOM attributes.', enum: ['string', 'number', 'boolean', 'json'] },
        cardinality: { type: 'string', description: 'single or multi (several values); multi applies to BASE_INFO only.', enum: ['single', 'multi'] },
        minSelections: { type: 'integer', minimum: 0, description: 'Least number of values for a multi attribute.' },
        maxSelections: { type: 'integer', minimum: 1, description: 'Most number of values for a multi attribute.' },
        visibility,
        isRequired: { type: 'boolean', description: 'Whether every user or role must have a value (default false).' },
        isActive: { type: 'boolean', description: 'Whether the attribute is in use (default true).' },
        userEditPolicy,
        viewOrder: { type: 'integer', description: 'Position in lists; lower comes first.' },
      },
      required: ['scope', 'key', 'sourceType'],
      additionalProperties: false,
    },
    output: { fields: [{ name: 'id', description: 'New attribute id.' }] },
    risk: 'sensitive',
  }),
  coreOperation('core.settings.updateAttribute', {
    routes: [
      { method: 'GET', path: '/api/settings/attributes' },
      { method: 'PUT', path: '/api/settings/attributes/:id(\\d+)' },
    ],
    summary: 'Changes an attribute definition: label, visibility, required, active, user edit policy or order (admins).',
    purpose: 'Rename an attribute, turn it off, or let users fill it themselves. Fields left out keep their value. Built-in attributes keep their key and type.',
    input: {
      type: 'object',
      properties: {
        id: attributeId,
        label: { type: 'string', description: 'New display label in English.', maxLength: 200 },
        visibility,
        isRequired: { type: 'boolean', description: 'Whether every user or role must have a value.' },
        isActive: { type: 'boolean', description: 'Whether the attribute is in use.' },
        userEditPolicy,
        viewOrder: { type: 'integer', description: 'Position in lists; lower comes first.' },
        minSelections: { type: 'integer', minimum: 0, description: 'Least number of values for a multi attribute.' },
        maxSelections: { type: 'integer', minimum: 1, description: 'Most number of values for a multi attribute.' },
      },
      required: ['id'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    tags: ['idempotent'],
    run: async (args, { dispatch }) => {
      const wanted = Number(args.id);
      for (const scope of ['USER', 'ROLE']) {
        const list = await dispatch({ method: 'GET', path: '/api/settings/attributes', query: { scope } });
        if (list.statusCode >= 300) return list;
        const row = (bodyOf<{ items?: Array<Record<string, unknown>> }>(list)?.items ?? [])
          .find((item) => Number(item.id) === wanted);
        if (row) {
          return dispatch({ method: 'PUT', path: attributePath(wanted), body: { ...row, ...pick(args, ATTRIBUTE_EDIT_KEYS) } });
        }
      }
      return { statusCode: 404, body: { error: `No attribute with id ${String(args.id)}.` } };
    },
  }),
  coreOperation('core.settings.deleteAttribute', {
    routes: [{ method: 'DELETE', path: '/api/settings/attributes/:id(\\d+)' }],
    summary: 'Deletes an attribute definition that no user or role has a value for (admins).',
    purpose: 'Remove an attribute nobody uses. Built-in attributes and attributes that still have values cannot be deleted; turn them off with core.settings.updateAttribute instead.',
    input: { type: 'object', properties: { id: attributeId }, required: ['id'], additionalProperties: false },
    risk: 'sensitive',
    tags: ['destructive'],
    run: async (args, { dispatch }) => dispatch({ method: 'DELETE', path: attributePath(args.id) }),
  }),
  coreOperation('core.settings.reorderAttributes', {
    routes: [{ method: 'PUT', path: '/api/settings/attributes/reorder' }],
    summary: 'Sets the display order of all user attributes or all role attributes (admins).',
    purpose: 'Change the order attributes appear in forms and lists. The list must hold every attribute id of the scope exactly once.',
    input: {
      type: 'object',
      properties: {
        scope: { type: 'string', description: 'USER or ROLE.', enum: ['USER', 'ROLE'] },
        orderedIds: { type: 'array', items: { type: 'integer' }, description: 'Every attribute id of the scope (from core.settings.attributes), in the new order.' },
      },
      required: ['scope', 'orderedIds'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    tags: ['idempotent'],
  }),

  // Profile fields and session context.
  coreOperation('core.settings.setProfileField', {
    routes: [
      { method: 'GET', path: '/api/settings/attributes/profile-fields' },
      { method: 'PUT', path: '/api/settings/attributes/profile-fields' },
    ],
    summary: 'Turns a profile field on or off and sets whether users may edit it themselves (admins).',
    purpose: 'Answer "let users change their own phone number" or "hide the national code field". Other profile fields are not touched; fields left out keep their value.',
    input: {
      type: 'object',
      properties: {
        profileField: { type: 'string', description: 'Profile field name (from core.settings.profileFields), such as mobile.', minLength: 1, maxLength: 100 },
        isActive: { type: 'boolean', description: 'Whether the field is shown and used.' },
        userEditPolicy: { ...userEditPolicy, description: 'Whether users may change the field themselves: NONE, WHEN_EMPTY (only while empty) or ALWAYS.' },
        labelEn: { type: 'string', description: 'English label of the field.', maxLength: 200 },
      },
      required: ['profileField'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    tags: ['idempotent'],
    run: async (args, { dispatch }) => {
      const path = '/api/settings/attributes/profile-fields';
      const current = await dispatch({ method: 'GET', path });
      if (current.statusCode >= 300) return current;
      const items = bodyOf<{ items?: Array<Record<string, unknown>> }>(current)?.items ?? [];
      const item = items.find((entry) => entry.profileField === args.profileField);
      if (!item) {
        return { statusCode: 404, body: { error: `No profile field "${String(args.profileField)}".`, fields: items.map((entry) => entry.profileField) } };
      }
      const next = {
        profileField: item.profileField,
        isActive: item.isActive,
        userEditPolicy: item.userEditPolicy,
        labelEn: item.labelEn,
        ...pick(args, ['isActive', 'userEditPolicy', 'labelEn']),
      };
      return dispatch({ method: 'PUT', path, body: { items: [next] } });
    },
  }),
  coreOperation('core.settings.setSessionContextEntry', {
    routes: [{ method: 'PUT', path: '/api/settings/session-context' }],
    summary: 'Sets whether one user fact is put in the session context on the server, in the browser, or both (admins).',
    purpose: 'Make an attribute or profile field available to record rules (server) or to pages (client). Other entries are not touched; built-in entries cannot change.',
    input: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Entry id (from core.settings.sessionContext), such as attr:USER:department, profile:mobile or user:email.', minLength: 1, maxLength: 200 },
        server: { type: 'boolean', description: 'Put the value in the server-side context, where record rules read it.' },
        client: { type: 'boolean', description: 'Send the value to the browser, where pages read it.' },
      },
      required: ['id', 'server', 'client'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    tags: ['idempotent'],
    run: async (args, { dispatch }) => dispatch({
      method: 'PUT',
      path: '/api/settings/session-context',
      body: { entries: [{ id: args.id, server: args.server === true, client: args.client === true }] },
    }),
  }),

  // Performance.
  coreOperation('core.settings.updatePerformance', {
    routes: [
      { method: 'GET', path: '/api/settings/performance' },
      { method: 'PUT', path: '/api/settings/performance' },
    ],
    summary: 'Changes performance settings such as database pool sizes, SQL Server memory or cache lifetimes (admins).',
    purpose: 'Tune the database pools or SQL Server memory after reading core.settings.performance. Fields left out keep their value. SQL Server options apply at once; pool sizes apply live where possible.',
    input: {
      type: 'object',
      properties: {
        sqlServerMaxMemoryMb: positiveInt('SQL Server max server memory, in MB.'),
        edgePoolMax: positiveInt('Most open connections per Data API (edge) database.'),
        edgePoolMin: positiveInt('Fewest open connections per Data API (edge) database.'),
        edgePoolIdleMs: positiveInt('Milliseconds an idle Data API connection stays open.'),
        edgePoolAcquireMs: positiveInt('Milliseconds to wait for a free Data API connection before failing.'),
        mssqlPoolMax: positiveInt('Most open connections to the control-plane database.'),
        mssqlPoolMin: positiveInt('Fewest open connections to the control-plane database.'),
        mssqlPoolIdleMs: positiveInt('Milliseconds an idle control-plane connection stays open.'),
        optimizeForAdHocWorkloads: { type: 'boolean', description: 'Turn the SQL Server "optimize for ad hoc workloads" option on or off.' },
        memberDirectoryCountCacheTtlMs: positiveInt('Milliseconds the member directory count is cached.'),
        dashboardWidgetCacheTtlMs: positiveInt('Milliseconds dashboard widget data is cached.'),
        serverPerfHeaderDetail: { type: 'boolean', description: 'Put the full SQL text in the performance response header; off avoids proxy errors.' },
      },
      additionalProperties: false,
    },
    risk: 'sensitive',
    tags: ['idempotent'],
    run: async (args, { dispatch }) => {
      const path = '/api/settings/performance';
      const current = await dispatch({ method: 'GET', path });
      if (current.statusCode >= 300) return current;
      const settings = bodyOf<{ settings?: Args }>(current)?.settings ?? {};
      return dispatch({ method: 'PUT', path, body: { ...settings, ...pick(args, PERFORMANCE_KEYS) } });
    },
  }),

  // Messaging channels (#51, #83).
  coreOperation('core.settings.updateMessagingDefaults', {
    routes: [{ method: 'PUT', path: '/api/settings/messaging' }],
    summary: 'Picks the default email and push channels for automatic messages, or which HTTP channels carry SMS (admins).',
    purpose: 'Answer "send system emails through the second mailbox", "use the other app for push", "send SMS through this provider". Fields left out keep their value. Channels themselves are added and edited in Settings; secrets never go through chat.',
    input: {
      type: 'object',
      properties: {
        defaultEmail: { type: 'string', description: 'Key of the EMAIL channel automatic email uses (from core.settings.messaging, settings.channels[].key where kind is EMAIL); "" for none.', maxLength: 8 },
        defaultPush: { type: 'string', description: 'Key of the PUSH channel (mobile app) automatic push uses (settings.channels[].key where kind is PUSH); "" for none.', maxLength: 8 },
        sms: {
          type: 'object',
          description: 'Replaces which HTTP channels (sending to mobile) carry SMS: { channelKey, prefixRoutes: [{ prefix, channelKey }] }. channelKey is the default ("" for no SMS); a number starting with prefix (an optional + and 1–8 digits, such as 075) uses that route\'s channel instead, at most 20 prefixes. Keys are settings.channels[].key where kind is HTTP.',
        },
      },
      additionalProperties: false,
    },
    risk: 'sensitive',
    tags: ['idempotent'],
  }),
  coreOperation('core.settings.deleteMessagingChannelInstance', {
    routes: [{ method: 'DELETE', path: '/api/settings/messaging/channels/:kind/:key' }],
    summary: 'Deletes a message channel (an email channel, a push app, or an HTTP channel such as an SMS service) and its stored secrets (admins).',
    purpose: 'Remove a channel nobody should send on any more. To pause it instead, turn it off in Settings. The in-app channel cannot be deleted. A default or SMS route that used the channel is cleared.',
    input: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['EMAIL', 'PUSH', 'HTTP'], description: 'The channel\'s kind (settings.channels[].kind).' },
        key: { type: 'string', description: 'Channel key (from core.settings.messaging, settings.channels[].key).', minLength: 8, maxLength: 8 },
      },
      required: ['kind', 'key'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    tags: ['destructive'],
    run: async (args, { dispatch }) => dispatch({
      method: 'DELETE',
      path: `/api/settings/messaging/channels/${encodeURIComponent(String(args.kind))}/${encodeURIComponent(String(args.key))}`,
    }),
  }),
  coreOperation('core.settings.testMessagingChannel', {
    routes: [{ method: 'POST', path: '/api/settings/messaging/test' }],
    summary: 'Sends a real test message on one channel (an email channel, a push app, or an HTTP channel such as SMS) and returns the service\'s answer (admins).',
    purpose: 'Check that a channel works before using it. Give exactly one target: a user, a mobile number, an email address, or a push topic. The message really goes out.',
    input: {
      type: 'object',
      properties: {
        channel: { type: 'string', description: 'The channel as <KIND>:<key>, such as EMAIL:platform or HTTP:k3h9x0pa (kind and key from core.settings.messaging, settings.channels[]).', minLength: 10, maxLength: 16 },
        userId: { type: 'integer', description: 'Send to this user (from core.users.list).', minimum: 1 },
        mobile: { type: 'string', description: 'Send to this mobile number (HTTP channels that need a mobile).', maxLength: 40 },
        email: { type: 'string', description: 'Send to this email address.', maxLength: 320 },
        topic: { type: 'string', description: 'Push only: the FCM topic, usually a mobile number.', maxLength: 100 },
        title: { type: 'string', description: 'Test title (default "Test message").', maxLength: 200 },
        body: { type: 'string', description: 'Test text.', maxLength: 1000 },
      },
      required: ['channel'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    run: async (args, { dispatch }) => {
      const to: Args = {};
      for (const key of ['userId', 'mobile', 'email', 'topic'] as const) {
        if (args[key] !== undefined) {
          to[key] = args[key];
          break;
        }
      }
      return dispatch({
        method: 'POST',
        path: '/api/settings/messaging/test',
        body: { channel: args.channel, to, title: args.title, body: args.body },
      });
    },
  }),

  // Route loading (boot and page-loading screen).
  coreOperation('core.settings.routeLoading', {
    routes: [{ method: 'GET', path: '/api/settings/route-loading/config' }],
    summary: 'Reads how the loading screen looks while the app or a page loads: logo, logo size, glow and breathing (admins).',
    purpose: 'Answer "is the logo shown while pages load".',
    input: NO_INPUT,
    output: {
      fields: [
        { name: 'config.showLogo', description: 'Whether the portal logo is shown.' },
        { name: 'config.logoSize', description: 'compact, default, large or xlarge.' },
        { name: 'config.logoGlow', description: 'Whether the logo glows.' },
        { name: 'config.logoBreathe', description: 'Whether the logo pulses gently.' },
        { name: 'config.stackGapRem', description: 'Space between logo and ring, in rem.' },
        { name: 'config.embedded', description: 'Overrides used inside embedded pages.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.settings.updateRouteLoading', {
    routes: [
      { method: 'GET', path: '/api/settings/route-loading/config' },
      { method: 'PUT', path: '/api/settings/route-loading/config' },
    ],
    summary: 'Changes the loading screen: show or hide the logo, its size, glow and breathing (admins).',
    purpose: 'Restyle the screen users see while the app or a page loads. Fields left out keep their value.',
    input: {
      type: 'object',
      properties: {
        showLogo: { type: 'boolean', description: 'Show the portal logo.' },
        logoSize: { type: 'string', description: 'Logo size.', enum: ['compact', 'default', 'large', 'xlarge'] },
        logoGlow: { type: 'boolean', description: 'Let the logo glow.' },
        logoBreathe: { type: 'boolean', description: 'Let the logo pulse gently.' },
        stackGapRem: { type: 'number', minimum: 0, maximum: 4, description: 'Space between logo and ring, in rem (0 to 4).' },
      },
      additionalProperties: false,
    },
    risk: 'sensitive',
    tags: ['idempotent'],
    run: async (args, { dispatch }) => {
      const path = '/api/settings/route-loading/config';
      const current = await dispatch({ method: 'GET', path });
      if (current.statusCode >= 300) return current;
      const config = bodyOf<{ config?: Args }>(current)?.config ?? {};
      return dispatch({ method: 'PUT', path, body: { ...config, ...pick(args, ROUTE_LOADING_KEYS) } });
    },
  }),

  // Studio tools (developer menu in the page header).
  coreOperation('core.settings.studioTools', {
    routes: [{ method: 'GET', path: '/api/settings/studio-tools/config' }],
    summary: 'Reads which Studio tools and builder areas are on: the header menu, each tool in it, Client Components and Server Functions (admins).',
    purpose: 'Answer "why is the Studio tools menu missing" or "why can I not edit components". Even when on, only administrators and developers see the menu.',
    input: NO_INPUT,
    output: {
      fields: [
        { name: 'config.enabled', description: 'Whether the menu is offered at all.' },
        { name: 'config.items.accessAssistant', description: 'Whether Access Assistant is in the menu.' },
        { name: 'config.items.inlineTranslations', description: 'Whether Inline translations is in the menu.' },
        { name: 'config.items.editComponent', description: 'Whether Edit component is in the menu.' },
        { name: 'config.items.pageLoadProfile', description: 'Whether Page load profile is in the menu.' },
        { name: 'config.builders.clientComponents', description: 'Whether Client Components and Base Components are open, and components can be changed.' },
        { name: 'config.builders.serverFunctions', description: 'Whether Server Functions and Developer Reference are open, and functions can be changed.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.settings.updateStudioTools', {
    routes: [
      { method: 'GET', path: '/api/settings/studio-tools/config' },
      { method: 'PUT', path: '/api/settings/studio-tools/config' },
    ],
    summary: 'Turns the Studio tools menu, single tools in it, or the Client Components and Server Functions areas on or off (admins).',
    purpose: 'Hide or show the menu or one tool, or close a builder area for everyone and for the assistant. Published pages and functions keep running. Fields left out keep their value.',
    input: {
      type: 'object',
      properties: {
        enabled: { type: 'boolean', description: 'Offer the menu. Off hides it whatever the tool switches say.' },
        accessAssistant: { type: 'boolean', description: 'Offer Access Assistant.' },
        inlineTranslations: { type: 'boolean', description: 'Offer Inline translations.' },
        editComponent: { type: 'boolean', description: 'Offer Edit component.' },
        pageLoadProfile: { type: 'boolean', description: 'Offer Page load profile.' },
        clientComponents: { type: 'boolean', description: 'Open Client Components and Base Components, and allow creating, changing and publishing components.' },
        serverFunctions: { type: 'boolean', description: 'Open Server Functions and Developer Reference, and allow creating and changing functions.' },
      },
      additionalProperties: false,
    },
    risk: 'sensitive',
    tags: ['idempotent'],
    run: async (args, { dispatch }) => {
      const path = '/api/settings/studio-tools/config';
      const current = await dispatch({ method: 'GET', path });
      if (current.statusCode >= 300) return current;
      const config = bodyOf<{ config?: { items?: Args; builders?: Args } & Args }>(current)?.config ?? {};
      return dispatch({
        method: 'PUT',
        path,
        body: {
          ...config,
          ...pick(args, ['enabled']),
          items: { ...config.items, ...pick(args, STUDIO_TOOLS_ITEM_IDS) },
          builders: { ...config.builders, ...pick(args, STUDIO_BUILDER_AREA_IDS) },
        },
      });
    },
  }),

  // Feedback configuration.
  coreOperation('core.settings.feedbackConfig', {
    routes: [{ method: 'GET', path: '/api/settings/feedback/config' }],
    summary: 'Reads the feedback settings: who may send feedback, attachments, limits, retention and routing rules (admins).',
    purpose: 'Answer "can anonymous visitors send feedback" or "where does new feedback go". To read feedback itself, use the feedback inbox.',
    input: NO_INPUT,
    output: {
      fields: [
        { name: 'config.policy', description: 'Policy: enabled, allowAuthenticated, allowAnonymous, requireSubject, requireTitle, allowAttachments, attachment limits, rate limits per hour, retentionDays, notifyAdminOnNew, showOnDashboard, showCommentAdd and showCommentList (the comment buttons on pages), allowSubmitterReplies, widgetPlacement, defaultRoutingTarget.' },
        { name: 'config.routingRules', description: 'Routing rules: priority, subjectId, portalSlug, target (user, role or unassigned), notifyTarget.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.settings.updateFeedbackPolicy', {
    routes: [
      { method: 'GET', path: '/api/settings/feedback/config' },
      { method: 'PUT', path: '/api/settings/feedback/config' },
    ],
    summary: 'Changes the feedback policy: turn feedback on or off, who may send it, attachments, rate limits and retention (admins).',
    purpose: 'Answer "turn off anonymous feedback" or "keep feedback for 90 days". Fields left out keep their value; routing rules are not changed here.',
    input: {
      type: 'object',
      properties: {
        enabled: { type: 'boolean', description: 'Feedback is on.' },
        allowAuthenticated: { type: 'boolean', description: 'Signed-in users may send feedback.' },
        allowAnonymous: { type: 'boolean', description: 'Visitors who are not signed in may send feedback.' },
        requireSubject: { type: 'boolean', description: 'A subject must be picked.' },
        requireTitle: { type: 'boolean', description: 'A title must be given.' },
        allowAttachments: { type: 'boolean', description: 'Files may be attached.' },
        notifyAdminOnNew: { type: 'boolean', description: 'Admins are notified of new feedback.' },
        showOnDashboard: { type: 'boolean', description: 'Recent feedback is shown on the admin dashboard.' },
        showCommentAdd: { type: 'boolean', description: 'Show the add-comment button on pages and windows.' },
        showCommentList: { type: 'boolean', description: 'Show the comment-list button on pages and windows.' },
        allowSubmitterReplies: { type: 'boolean', description: 'The sender may reply in the thread.' },
        rateLimitPerUserPerHour: { type: 'integer', minimum: 0, description: 'Most feedback a signed-in user may send per hour.' },
        rateLimitPerIpPerHour: { type: 'integer', minimum: 0, description: 'Most feedback one IP address may send per hour.' },
        retentionDays: { type: 'integer', minimum: 1, description: 'Days feedback is kept before removal.' },
      },
      additionalProperties: false,
    },
    risk: 'sensitive',
    tags: ['idempotent'],
    run: async (args, { dispatch }) => {
      const path = '/api/settings/feedback/config';
      const current = await dispatch({ method: 'GET', path });
      if (current.statusCode >= 300) return current;
      const config = bodyOf<{ config?: { policy?: Args } & Args }>(current)?.config ?? {};
      return dispatch({ method: 'PUT', path, body: { ...config, policy: { ...(config.policy ?? {}), ...pick(args, FEEDBACK_POLICY_KEYS) } } });
    },
  }),

  // Appearance.
  coreOperation('core.appearance.session', {
    routes: [{ method: 'GET', path: '/api/appearance/session' }],
    summary: 'Reads my sidebar and page-width settings for a portal, with the portal defaults and what is in effect.',
    purpose: 'Answer "is my sidebar collapsed" or "may I change the page width here".',
    input: {
      type: 'object',
      properties: { mountId: { type: 'string', description: 'Portal mount id, such as studio (default studio).', maxLength: 200 } },
      additionalProperties: false,
    },
    output: {
      fields: [
        { name: 'mountId', description: 'The portal mount read.' },
        { name: 'portalDefaults', description: 'Portal defaults: sidebarDefaultCollapsed, sidebarCollapsePolicy, allowUserSidebarPreference, sidebarExpandedWidthPx, layoutWidth, layoutWidthUserControl.' },
        { name: 'userExperience', description: 'My own choices (sidebarCollapsed, layoutWidth, colorMode), or null.' },
        { name: 'effective', description: 'What is in effect after combining both.' },
        { name: 'isAdmin', description: 'Whether I may change the portal defaults.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.appearance.updateMine', {
    routes: [{ method: 'PUT', path: '/api/appearance/me' }],
    summary: 'Saves my own sidebar (collapsed or open), page width (fluid or bounded) and color mode (light, dim, dark or auto) choice.',
    purpose: 'Answer "keep my sidebar collapsed", "use the full screen width" or "switch to dark mode". Sidebar and width apply only where the portal lets users choose.',
    input: {
      type: 'object',
      properties: {
        sidebarCollapsed: { type: 'boolean', description: 'true to keep the sidebar collapsed, false to keep it open.' },
        layoutWidth: { type: 'string', description: 'fluid (full width) or bounded (centered, limited width).', enum: ['fluid', 'bounded'] },
        colorMode: { type: 'string', description: 'light, dim (soft dark), dark, or auto (follow the device setting).', enum: ['light', 'dim', 'dark', 'auto'] },
      },
      additionalProperties: false,
    },
    risk: 'write',
    tags: ['idempotent'],
  }),
  coreOperation('core.appearance.resetMine', {
    routes: [{ method: 'POST', path: '/api/appearance/me/reset' }],
    summary: 'Clears my own sidebar and page-width choices so the portal defaults apply again; my color mode stays.',
    purpose: 'Answer "reset my layout to the default".',
    input: NO_INPUT,
    risk: 'write',
    tags: ['idempotent'],
  }),
  coreOperation('core.appearance.setPortalDefaults', {
    routes: [{ method: 'PUT', path: '/api/appearance/portal-defaults/:mountId' }],
    summary: 'Sets a portal\'s default sidebar and page-width behavior for every user (admins).',
    purpose: 'Answer "collapse the sidebar by default in the studio" or "stop users changing the page width". Fields left out keep their value.',
    input: {
      type: 'object',
      properties: {
        mountId: { type: 'string', description: 'Portal mount id (from core.platform.listMounts), such as studio.', minLength: 1, maxLength: 200 },
        sidebarDefaultCollapsed: { type: 'boolean', description: 'Sidebar starts collapsed.' },
        sidebarCollapsePolicy: { type: 'string', description: 'How a collapsed sidebar looks: rail (icons only) or hidden.', enum: ['rail', 'hidden'] },
        allowUserSidebarPreference: { type: 'boolean', description: 'Users may keep their own sidebar choice.' },
        sidebarExpandedWidthPx: { type: 'integer', minimum: 220, maximum: 360, description: 'Width of the open sidebar, in pixels (220 to 360).' },
        layoutWidth: { type: 'string', description: 'Default page width: fluid or bounded.', enum: ['fluid', 'bounded'] },
        layoutWidthUserControl: { type: 'boolean', description: 'Users may change the page width.' },
      },
      required: ['mountId'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    tags: ['idempotent'],
  }),
  coreOperation('core.appearance.themePreset', {
    routes: [{ method: 'GET', path: '/api/appearance/presets/:swatchId' }],
    summary: 'Reads the built-in Studio colors behind one accent swatch.',
    purpose: 'See the colors behind an accent, such as blue-core. These are the locked Studio skin; portals have their own theme.',
    input: {
      type: 'object',
      properties: { swatchId: { type: 'string', description: 'Accent swatch id: color and intensity, such as blue-core, teal-soft or green-deep.', minLength: 1, maxLength: 100 } },
      required: ['swatchId'],
      additionalProperties: false,
    },
    output: {
      fields: [
        { name: 'preset.id', description: 'Swatch id.' },
        { name: 'preset.name', description: 'Swatch name.' },
        { name: 'preset.baseHex', description: 'Base accent color.' },
        { name: 'preset.tokens', description: 'Theme color tokens.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.appearance.portalTheme', {
    routes: [{ method: 'GET', path: '/api/appearance/portal-theme/:portal' }],
    summary: 'Reads a portal\'s brand theme: its accent, color overrides and contrast results, plus the Studio default accent.',
    purpose: 'Answer "what color is the shop portal" or "does the portal theme pass contrast". Inside a portal its theme wins over each user\'s own accent.',
    input: {
      type: 'object',
      properties: { portal: { type: 'string', description: 'Portal URL segment, as on the Portals page, such as home or site. Studio has no portal theme.', minLength: 1, maxLength: 200 } },
      required: ['portal'],
      additionalProperties: false,
    },
    output: {
      fields: [
        { name: 'theme', description: 'The saved theme (accentHex, tokens, colorMode when the portal is pinned to one mode, updatedAt), or null when the portal wears the platform default.' },
        { name: 'resolvedTokens', description: 'Every color the portal paints, or null.' },
        { name: 'contrast', description: 'Each text and fill pair with its contrast ratio and whether it passes 4.5:1.' },
        { name: 'studioDefaultAccentHex', description: 'Studio accent for users who never picked one, or null for the platform default.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.appearance.setPortalTheme', {
    routes: [{ method: 'PUT', path: '/api/appearance/portal-theme/:portal' }],
    summary: 'Sets a portal\'s brand theme for every user: its accent, optional color overrides and optional pinned Light / Dim / Dark mode (admins).',
    purpose: 'Answer "make the shop portal green" or "keep the shop portal always dark" (read its theme first and send its accent and tokens back). Refused when any text would fall below 4.5:1 contrast; the answer lists the failing pairs.',
    input: {
      type: 'object',
      properties: {
        portal: { type: 'string', description: 'Portal URL segment, as on the Portals page, such as home or site. Studio has no portal theme.', minLength: 1, maxLength: 200 },
        accentHex: { type: 'string', description: 'Brand accent as #rrggbb (six hex digits).', minLength: 7, maxLength: 7 },
        tokens: { type: 'object', description: 'Optional overrides of theme tokens: CSS variable name (such as --app-shell-bg) to value. Left out, the accent derives every color.' },
        colorMode: { type: 'string', enum: ['light', 'dim', 'dark', 'personal'], description: 'Pins the portal to one color mode for every user. personal removes the pin, so each user keeps their own mode; left out keeps what is saved.' },
      },
      required: ['portal', 'accentHex'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    tags: ['idempotent'],
  }),
  coreOperation('core.appearance.resetPortalTheme', {
    routes: [{ method: 'DELETE', path: '/api/appearance/portal-theme/:portal' }],
    summary: 'Removes a portal\'s brand theme so it wears the platform default colors again (admins).',
    purpose: 'Answer "reset the shop portal colors".',
    input: {
      type: 'object',
      properties: { portal: { type: 'string', description: 'Portal URL segment, as on the Portals page, such as home or site. Studio has no portal theme.', minLength: 1, maxLength: 200 } },
      required: ['portal'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    tags: ['idempotent'],
  }),
  coreOperation('core.appearance.setStudioDefaultAccent', {
    routes: [{ method: 'PUT', path: '/api/appearance/studio-default-accent' }],
    summary: 'Sets the Studio accent color for users who never picked their own (admins).',
    purpose: 'Answer "make blue the default Studio color". Must be one of the palette swatches; users can still pick their own.',
    input: {
      type: 'object',
      properties: { accentHex: { type: 'string', description: 'A palette swatch color as #rrggbb (six hex digits), from the accent palette.', minLength: 7, maxLength: 7 } },
      required: ['accentHex'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    tags: ['idempotent'],
  }),

  // Retention.
  coreOperation('core.retention.testDestination', {
    routes: [{ method: 'POST', path: '/api/retention/test-destination' }],
    summary: 'Checks that an archive destination database for old logs and history can be reached (admins).',
    purpose: 'Answer "does the log archive database work" before running retention. Nothing is archived.',
    input: {
      type: 'object',
      properties: { connectionId: { type: 'string', description: 'Destination id (from core.retention.destinations).', minLength: 1, maxLength: 200 } },
      required: ['connectionId'],
      additionalProperties: false,
    },
    risk: 'write',
    tags: ['idempotent'],
  }),

  // End-user AI assist.
  coreOperation('core.eua.settings', {
    routes: [{ method: 'GET', path: '/api/eua/settings' }],
    summary: 'Reads the end-user AI field help settings: which helpers are on, default models, rate limit and personal-data warnings.',
    purpose: 'Answer "is AI autocomplete on in forms". This is the in-form help for end users, not the chat assistant.',
    input: NO_INPUT,
    output: {
      fields: [
        { name: 'settings.capabilities', description: 'Each helper (such as eua.autocomplete, eua.imageOcr) and whether it is on.' },
        { name: 'settings.defaultTextModelId', description: 'Model for text helpers, if set.' },
        { name: 'settings.defaultVisionModelId', description: 'Model for image helpers, if set.' },
        { name: 'settings.userRateLimitPerMinute', description: 'Most helper calls per user per minute, if set.' },
        { name: 'settings.piiWarningEnabled', description: 'Users are warned before personal data is sent.' },
        { name: 'settings.piiOptInRequired', description: 'Users must agree before personal data is sent.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.eua.updateSettings', {
    routes: [
      { method: 'GET', path: '/api/eua/settings' },
      { method: 'PUT', path: '/api/eua/settings' },
    ],
    summary: 'Turns an end-user AI field helper on or off, or changes its models, rate limit and personal-data warnings (admins and developers).',
    purpose: 'Answer "turn off AI autocomplete in forms" or "limit AI help to 10 calls a minute". Fields left out keep their value.',
    input: {
      type: 'object',
      properties: {
        capability: { type: 'string', description: 'Helper to turn on or off; use with capabilityEnabled.', enum: EUA_CAPABILITY_KEYS },
        capabilityEnabled: { type: 'boolean', description: 'true to turn the helper on, false to turn it off.' },
        piiWarningEnabled: { type: 'boolean', description: 'Warn users before personal data is sent.' },
        piiOptInRequired: { type: 'boolean', description: 'Users must agree before personal data is sent.' },
        userRateLimitPerMinute: { type: 'integer', minimum: 1, description: 'Most helper calls per user per minute.' },
        defaultTextModelId: { type: 'string', description: 'Model id for text helpers (from the AI model settings).', maxLength: 200 },
        defaultVisionModelId: { type: 'string', description: 'Model id for image helpers (from the AI model settings).', maxLength: 200 },
      },
      additionalProperties: false,
    },
    risk: 'sensitive',
    tags: ['idempotent'],
    run: async (args, { dispatch }) => {
      const path = '/api/eua/settings';
      const current = await dispatch({ method: 'GET', path });
      if (current.statusCode >= 300) return current;
      const settings = bodyOf<{ settings?: { capabilities?: Args } & Args }>(current)?.settings ?? {};
      const capabilities = { ...(settings.capabilities ?? {}) };
      if (typeof args.capability === 'string' && typeof args.capabilityEnabled === 'boolean') {
        capabilities[args.capability] = args.capabilityEnabled;
      }
      return dispatch({ method: 'PUT', path, body: { ...settings, ...pick(args, EUA_SETTING_KEYS), capabilities } });
    },
  }),
  coreOperation('core.eua.vocabContext', {
    routes: [{ method: 'GET', path: '/api/eua/vocab-context/:id' }],
    summary: 'Reads the AI guidance of a base info item: the hint shown to users and the rubric AI validation checks against (admins and developers).',
    purpose: 'See what AI field validation expects for a vocabulary value before changing it.',
    input: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Base info item id (from core.baseInfo.options).', minLength: 1, maxLength: 200 } },
      required: ['id'],
      additionalProperties: false,
    },
    output: {
      fields: [
        { name: 'record.id', description: 'Base info item id.' },
        { name: 'record.parentId', description: 'Parent list id.' },
        { name: 'record.title', description: 'Item title.' },
        { name: 'record.userGuidance', description: 'Hint shown to users.' },
        { name: 'record.semanticRubric', description: 'Rubric AI validation checks text against.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.eua.updateVocabContext', {
    routes: [
      { method: 'GET', path: '/api/eua/vocab-context/:id' },
      { method: 'PATCH', path: '/api/eua/vocab-context/:id' },
    ],
    summary: 'Changes the AI guidance of a base info item: the user hint or the validation rubric (admins and developers).',
    purpose: 'Tell AI field validation what a good answer looks like for a vocabulary value. A field left out keeps its value; an empty string clears it.',
    input: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Base info item id (from core.baseInfo.options).', minLength: 1, maxLength: 200 },
        userGuidance: { type: 'string', description: 'Hint shown to users filling the field.', maxLength: 4000 },
        semanticRubric: { type: 'string', description: 'Rubric AI validation checks text against.', maxLength: 4000 },
      },
      required: ['id'],
      additionalProperties: false,
    },
    risk: 'write',
    tags: ['idempotent'],
    run: async (args, { dispatch }) => {
      const path = `/api/eua/vocab-context/${encodeURIComponent(String(args.id))}`;
      const current = await dispatch({ method: 'GET', path });
      if (current.statusCode >= 300) return current;
      const record = bodyOf<{ record?: Args }>(current)?.record ?? {};
      return dispatch({
        method: 'PATCH',
        path,
        body: {
          userGuidance: args.userGuidance ?? record.userGuidance ?? '',
          semanticRubric: args.semanticRubric ?? record.semanticRubric ?? '',
        },
      });
    },
  }),
];
