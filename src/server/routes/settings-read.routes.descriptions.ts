import type { OperationDefinition } from '../services/api-catalog/operationRegistry';
import { coreOperation, NO_INPUT } from '../services/api-catalog/coreOperation';

/**
 * #321 Phase 2 wave 2 — description contract of the read side of settings.routes.ts and
 * settings-attributes.routes.ts, plus dashboard.routes.ts and about.routes.ts. All admin-only except
 * About. Chat does not change platform settings (Q3: writes stay undescribed). The whole settings file
 * and the security settings may carry secrets and are `chat-excluded` (nonOperationRoutes.ts).
 */

export const SETTINGS_READ_OPERATIONS: OperationDefinition[] = [
  coreOperation('core.settings.attributes', {
    routes: [{ method: 'GET', path: '/api/settings/attributes' }],
    summary: 'Lists the attributes defined for users or for roles, such as department or region (admins).',
    purpose: 'Answer "which attributes can a user have".',
    lookupFor: 'attribute definition',
    input: {
      type: 'object',
      properties: { scope: { type: 'string', description: 'USER for user attributes, ROLE for role attributes.', enum: ['USER', 'ROLE'] } },
      required: ['scope'],
      additionalProperties: false,
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.settings.profileFields', {
    routes: [{ method: 'GET', path: '/api/settings/attributes/profile-fields' }],
    summary: 'Lists the profile fields and whether users may edit each one themselves (admins).',
    purpose: 'Answer "can users change their own phone number".',
    input: NO_INPUT,
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.settings.sessionContext', {
    routes: [{ method: 'GET', path: '/api/settings/session-context' }],
    summary: 'Lists the values put in every user\'s session context, used by policies and defaults (admins).',
    purpose: 'See which user facts rules can rely on.',
    input: NO_INPUT,
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.settings.performance', {
    routes: [{ method: 'GET', path: '/api/settings/performance' }],
    summary: 'Reads the performance settings: database pool sizes, SQL Server memory and cache times (admins).',
    purpose: 'Answer "how big is the database pool".',
    input: NO_INPUT,
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.settings.messaging', {
    routes: [{ method: 'GET', path: '/api/settings/messaging' }],
    summary: 'Reads the messaging channels by name: the in-app channel, email channels, push channels (one per mobile app) and HTTP channels (webhooks and APIs, such as SMS services), with the defaults automatic messages use (admins).',
    purpose: 'Answer "which channels can we send messages on", "is SMS set up", "is push configured", "which mailbox sends system email". Secret values are never returned.',
    input: NO_INPUT,
    output: {
      fields: [
        { name: 'settings.channels[].kind', description: 'IN_APP, EMAIL, PUSH or HTTP.' },
        { name: 'settings.channels[].key', description: 'Technical key; the channel is <KIND>:<key> when sending, such as EMAIL:platform.' },
        { name: 'settings.channels[].name', description: 'The name the admin gave the channel, such as "Main SMS".' },
        { name: 'settings.channels[].enabled', description: 'Whether the channel may be used.' },
        { name: 'settings.channels[].lastTest', description: 'Time and outcome of the last test send.' },
        { name: 'settings.channels[].smtp', description: 'Email channels: their own SMTP server (host, port, secure, user, fromEmail, fromName). The password is never returned.' },
        { name: 'settings.channels[].smtpConfigured', description: 'Email channels: whether the channel has an SMTP host, so mail actually goes out.' },
        { name: 'settings.channels[].hasPassword', description: 'Email channels: whether an SMTP password is stored.' },
        { name: 'settings.channels[].topicNamespace', description: 'Push channels: FCM topic namespace; a user\'s topic is their mobile number.' },
        { name: 'settings.channels[].credential.configured', description: 'Push channels: whether a Firebase service account is saved.' },
        { name: 'settings.channels[].method', description: 'HTTP channels: GET, POST or PUT.' },
        { name: 'settings.channels[].recipientField', description: 'HTTP channels: mobile, email or none, what the recipient must have.' },
        { name: 'settings.defaults.email', description: 'Key of the email channel automatic email (notification preferences) uses; null when none.' },
        { name: 'settings.defaults.push', description: 'Key of the push channel automatic push uses; null when none.' },
        { name: 'settings.sms.channelKey', description: 'Key of the HTTP channel that carries SMS the platform and packages send (such as a registration text); null when SMS is not set up.' },
        { name: 'settings.sms.prefixRoutes[]', description: 'Numbers starting with prefix go out on channelKey instead; the longest matching prefix wins.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.settings.apiExposure', {
    routes: [{ method: 'GET', path: '/api/settings/api-exposure/status' }],
    summary: 'Reads which APIs are open to the internet and which are internal only, with rate limits (admins).',
    purpose: 'Answer "is the public API exposed".',
    input: NO_INPUT,
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.dashboard.summary', {
    routes: [{ method: 'GET', path: '/api/dashboard/summary' }],
    summary: 'Reads the admin dashboard summary: platform health, recent log activity and jobs, and the next scheduled run (admins).',
    purpose: 'Answer "how is the platform doing".',
    input: NO_INPUT,
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.about.get', {
    routes: [{ method: 'GET', path: '/api/about' }],
    summary: 'Reads the product name, version, build, installed packages and last migration.',
    purpose: 'Answer "which version are we on".',
    input: NO_INPUT,
    risk: 'read',
    tags: ['idempotent'],
  }),
];
