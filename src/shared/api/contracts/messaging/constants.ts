import type {
  EmailSmtpConfig,
  HttpChannelBodyFormat,
  HttpChannelMethod,
  HttpChannelRecipientField,
  MessagingChannelKind,
  PlatformMessagingConfig,
} from './types';

export const MESSAGING_BLOB_KEY = 'platformMessaging' as const;
export const MESSAGING_CONFIG_VERSION = 2 as const;

export const MESSAGING_CHANNEL_KINDS: readonly MessagingChannelKind[] = ['IN_APP', 'EMAIL', 'PUSH', 'HTTP'];
/**
 * Generated key length; `<KIND>:` + key fits the 16-character channel column of
 * `base_user_message_dispatches` (the longest prefix, `IN_APP:`, leaves 9).
 */
export const MESSAGING_CHANNEL_KEY_LENGTH = 8;
/**
 * Key of the one IN_APP channel and of the EMAIL and PUSH channels a fresh install (or the #83
 * migration) starts with. Channels added later get a generated key.
 */
export const PLATFORM_CHANNEL_KEY = 'platform';
/** Event type of a notification preference that adds an email copy of every notification without its own preference. */
export const ALL_NOTIFICATIONS_EVENT_TYPE = '*';
export const MESSAGING_CHANNELS_MAX = 60;
export const MESSAGING_CHANNEL_NAME_MAX = 80;

export const HTTP_CHANNEL_METHODS: readonly HttpChannelMethod[] = ['GET', 'POST', 'PUT'];
export const HTTP_CHANNEL_BODY_FORMATS: readonly HttpChannelBodyFormat[] = ['none', 'json', 'form'];
export const HTTP_CHANNEL_RECIPIENT_FIELDS: readonly HttpChannelRecipientField[] = ['mobile', 'email', 'none'];

export const HTTP_CHANNEL_URL_MAX = 2000;
export const HTTP_CHANNEL_BODY_MAX = 8000;
export const HTTP_CHANNEL_HEADERS_MAX = 20;
export const HTTP_CHANNEL_SECRETS_MAX = 10;
export const HTTP_CHANNEL_TIMEOUT_DEFAULT_MS = 10_000;
export const HTTP_CHANNEL_TIMEOUT_MIN_MS = 1_000;
export const HTTP_CHANNEL_TIMEOUT_MAX_MS = 30_000;
/** Characters of the response kept in test results and the dispatch ledger. */
export const HTTP_CHANNEL_RESPONSE_SNIPPET_MAX = 500;

export const DEFAULT_PUSH_TOPIC_NAMESPACE = 'appendo';

/**
 * The only placeholders a channel template may use. `{secret.<name>}` is allowed for each of the
 * channel's own secret names.
 */
export const HTTP_CHANNEL_PLACEHOLDERS = [
  'recipient.mobile',
  'recipient.email',
  'recipient.username',
  'recipient.id',
  'title',
  'body',
  'href',
] as const;

export type HttpChannelPlaceholder = (typeof HTTP_CHANNEL_PLACEHOLDERS)[number];

/** SMTP of a new email channel: nothing set up yet (sends are only logged until a host is set). */
export const DEFAULT_EMAIL_SMTP: EmailSmtpConfig = {
  host: '',
  port: 587,
  secure: false,
  user: '',
  fromEmail: '',
  fromName: 'AppEndO',
};
export const SMTP_FIELD_MAX = 200;

/** A fresh install: the in-app channel and one email channel (the default), no push, no HTTP. */
export const DEFAULT_PLATFORM_MESSAGING_CONFIG: PlatformMessagingConfig = {
  version: MESSAGING_CONFIG_VERSION,
  channels: [
    { kind: 'IN_APP', key: PLATFORM_CHANNEL_KEY, name: 'In-app', enabled: true, lastTest: null },
    { kind: 'EMAIL', key: PLATFORM_CHANNEL_KEY, name: 'Email', enabled: true, smtp: DEFAULT_EMAIL_SMTP, lastTest: null },
  ],
  defaults: { email: PLATFORM_CHANNEL_KEY, push: null },
  sms: { channelKey: null, prefixRoutes: [] },
};

export const SMS_PREFIX_ROUTES_MAX = 20;
/** A number prefix: an optional + and 1–8 digits. */
export const SMS_PREFIX_PATTERN = /^\+?[0-9]{1,8}$/;
