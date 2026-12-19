/**
 * Messaging channels (issues #51, #83): the outbound paths a platform message can go out on.
 * Every channel is an instance of one of four kinds, set up in Settings → Messaging channels and
 * known by its name. Its dispatch key is `<KIND>:<key>`, for example `EMAIL:k3h9x0pa`.
 * IN_APP has exactly one instance (`IN_APP:platform`); EMAIL, PUSH and HTTP can have many.
 */
export type MessagingChannelKind = 'IN_APP' | 'EMAIL' | 'PUSH' | 'HTTP';
export type MessagingChannelKey = `${MessagingChannelKind}:${string}`;

export type HttpChannelMethod = 'GET' | 'POST' | 'PUT';
export type HttpChannelBodyFormat = 'none' | 'json' | 'form';
/** The recipient field an HTTP channel needs: a user without it cannot get a message on the channel. */
export type HttpChannelRecipientField = 'mobile' | 'email' | 'none';

export type HttpChannelHeader = {
  name: string;
  /** Text with placeholders, for example `Bearer {secret.apiKey}`. */
  valueTemplate: string;
};

export type HttpChannelSuccessRule = {
  /** JSON path in the response body, for example `return.status`. Empty: the HTTP status alone decides. */
  jsonPath: string;
  /** Value the field must equal (compared as text). Used only with jsonPath. */
  equals: string;
};

export type MessagingChannelLastTest = {
  at: string;
  ok: boolean;
  status: number | null;
};

/** Fields every channel instance has. */
type MessagingChannelBase = {
  /** Short key, fixed after create (8 lowercase letters and digits); dispatch key `<KIND>:<key>`. */
  key: string;
  /** Operator-given name, unique among all channels (case-insensitive); how the channel is known everywhere. */
  name: string;
  enabled: boolean;
  lastTest: MessagingChannelLastTest | null;
};

/** The one in-app channel: a row in `base_user_notifications`. */
export type InAppChannelConfig = MessagingChannelBase & { kind: 'IN_APP' };

/** How an email channel reaches its SMTP server. The password is in the credential vault (owner id = key). */
export type EmailSmtpConfig = {
  host: string;
  port: number;
  /** true: implicit TLS (usually port 465); false: STARTTLS (usually 587). */
  secure: boolean;
  user: string;
  fromEmail: string;
  fromName: string;
};

/** An email channel: its own SMTP server. Without a host, sends are only logged. */
export type EmailChannelConfig = MessagingChannelBase & { kind: 'EMAIL'; smtp: EmailSmtpConfig };

/**
 * A push channel: one mobile app. Its Firebase service account is in the credential vault (owner
 * id = key); a user's push target is the FCM topic named by their mobile number inside the namespace.
 */
export type PushChannelConfig = MessagingChannelBase & {
  kind: 'PUSH';
  topicNamespace: string;
};

/** Stored config of one HTTP channel (no secret values). */
export type HttpChannelConfig = MessagingChannelBase & {
  kind: 'HTTP';
  method: HttpChannelMethod;
  urlTemplate: string;
  headers: HttpChannelHeader[];
  bodyFormat: HttpChannelBodyFormat;
  bodyTemplate: string;
  recipientField: HttpChannelRecipientField;
  success: HttpChannelSuccessRule;
  timeoutMs: number;
  /** Names of secrets usable as `{secret.<name>}`; the values live in the credential vault. */
  secretNames: string[];
};

export type MessagingChannelConfig = InAppChannelConfig | EmailChannelConfig | PushChannelConfig | HttpChannelConfig;

/** Numbers starting with `prefix` go out on this HTTP channel instead of the default one. */
export type SmsPrefixRoute = { prefix: string; channelKey: string };

/**
 * Which HTTP channels (recipient field mobile) carry SMS that platform and package code send, such
 * as a registration text. `channelKey` null: SMS is not set up. The longest matching prefix wins.
 */
export type SmsRouting = { channelKey: string | null; prefixRoutes: SmsPrefixRoute[] };

/**
 * The channel automated sends use when they do not name one (instance keys, not dispatch keys).
 * The SMS default is `sms.channelKey`.
 */
export type MessagingDefaults = { email: string | null; push: string | null };

/** The `platformMessaging` settings blob. */
export type PlatformMessagingConfig = {
  version: 2;
  channels: MessagingChannelConfig[];
  defaults: MessagingDefaults;
  sms: SmsRouting;
};

export type PushCredentialSummary = {
  configured: boolean;
  projectId: string | null;
  clientEmail: string | null;
};

export type InAppChannelView = InAppChannelConfig;
export type EmailChannelView = EmailChannelConfig & {
  /** The channel has an SMTP host, so mail can actually go out. */
  smtpConfigured: boolean;
  /** An SMTP password is stored (the value is never returned). */
  hasPassword: boolean;
};
export type PushChannelView = PushChannelConfig & { credential: PushCredentialSummary };
export type HttpChannelView = HttpChannelConfig & {
  /** Secret names with whether a value is stored. Values are never returned. */
  secrets: Array<{ name: string; hasValue: boolean }>;
};
export type MessagingChannelView = InAppChannelView | EmailChannelView | PushChannelView | HttpChannelView;

/** GET /api/settings/messaging response body (`settings`). */
export type MessagingSettingsView = {
  channels: MessagingChannelView[];
  defaults: MessagingDefaults;
  sms: SmsRouting;
};

/** Create / update body of an HTTP channel. A secret with an empty value keeps the stored one. */
export type HttpChannelInput = {
  name: string;
  enabled: boolean;
  method: HttpChannelMethod;
  urlTemplate: string;
  headers: HttpChannelHeader[];
  bodyFormat: HttpChannelBodyFormat;
  bodyTemplate: string;
  recipientField: HttpChannelRecipientField;
  success: HttpChannelSuccessRule;
  timeoutMs: number;
  secrets: Array<{ name: string; value: string }>;
};

/**
 * Create / update body of a channel. IN_APP cannot be created (there is one). A PUSH
 * `serviceAccountJson` left empty keeps the stored one.
 */
export type MessagingChannelInput =
  | { kind: 'IN_APP'; name: string; enabled: boolean }
  | { kind: 'EMAIL'; name: string; enabled: boolean; smtp: EmailSmtpConfig; smtpPass: string; clearPassword: boolean }
  | { kind: 'PUSH'; name: string; enabled: boolean; topicNamespace: string; serviceAccountJson: string }
  | ({ kind: 'HTTP' } & HttpChannelInput);

/** PUT /api/settings/messaging body: defaults and SMS routing; a field left out keeps its value. */
export type MessagingDefaultsUpdate = {
  /** Instance key of the default EMAIL channel; empty string: none. */
  defaultEmail?: string;
  /** Instance key of the default PUSH channel; empty string: none. */
  defaultPush?: string;
  /** Replaces the SMS routing. Empty channelKey: no SMS channel. */
  sms?: { channelKey: string; prefixRoutes: SmsPrefixRoute[] };
};

/** A channel as offered to a sender for one recipient. */
export type MessagingChannelOption = {
  channel: MessagingChannelKey;
  kind: MessagingChannelKind;
  name: string;
  available: boolean;
  /** Why the channel cannot reach this recipient, when unavailable. */
  reason: MessagingChannelUnavailableReason | null;
};

/** Contact details of a send-dialog recipient, as the channels endpoint returns them. */
export type MessagingRecipientContact = { username: string; email: string; mobile: string };

export type MessagingChannelUnavailableReason =
  | 'RECIPIENT_NO_EMAIL'
  | 'RECIPIENT_NO_MOBILE'
  | 'SMTP_NOT_CONFIGURED'
  | 'PUSH_NOT_CONFIGURED';

/** Who a test message goes to. */
export type MessagingTestTarget =
  | { userId: number }
  | { mobile: string }
  | { email: string }
  | { topic: string };

export type MessagingTestResult = {
  ok: boolean;
  status: number | null;
  responseSnippet: string;
  durationMs: number;
  error: string | null;
};

/** Result of sending one message on one channel. */
export type MessagingChannelSendResult = {
  channel: MessagingChannelKey;
  name: string;
  ok: boolean;
  errorCode: string | null;
  safeMessage: string | null;
};
