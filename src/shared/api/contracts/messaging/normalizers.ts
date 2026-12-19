import {
  DEFAULT_PLATFORM_MESSAGING_CONFIG,
  DEFAULT_PUSH_TOPIC_NAMESPACE,
  HTTP_CHANNEL_BODY_FORMATS,
  HTTP_CHANNEL_BODY_MAX,
  HTTP_CHANNEL_HEADERS_MAX,
  HTTP_CHANNEL_METHODS,
  HTTP_CHANNEL_RECIPIENT_FIELDS,
  HTTP_CHANNEL_SECRETS_MAX,
  HTTP_CHANNEL_TIMEOUT_DEFAULT_MS,
  HTTP_CHANNEL_TIMEOUT_MAX_MS,
  HTTP_CHANNEL_TIMEOUT_MIN_MS,
  HTTP_CHANNEL_URL_MAX,
  MESSAGING_CHANNEL_KINDS,
  MESSAGING_CHANNEL_NAME_MAX,
  MESSAGING_CONFIG_VERSION,
  PLATFORM_CHANNEL_KEY,
  SMS_PREFIX_PATTERN,
  SMS_PREFIX_ROUTES_MAX,
  DEFAULT_EMAIL_SMTP,
  SMTP_FIELD_MAX,
} from './constants';
import { findUnknownPlaceholders } from './template';
import type {
  HttpChannelBodyFormat,
  HttpChannelConfig,
  HttpChannelHeader,
  HttpChannelInput,
  HttpChannelMethod,
  HttpChannelRecipientField,
  MessagingChannelConfig,
  MessagingChannelInput,
  MessagingChannelKey,
  MessagingChannelKind,
  MessagingChannelLastTest,
  PlatformMessagingConfig,
  SmsPrefixRoute,
  SmsRouting,
  EmailSmtpConfig,
} from './types';

type UnknownRecord = Record<string, unknown>;

const asRecord = (value: unknown): UnknownRecord => (
  value && typeof value === 'object' && !Array.isArray(value) ? value as UnknownRecord : {}
);

const asString = (value: unknown): string => (typeof value === 'string' ? value : '');

const asBool = (value: unknown, fallback: boolean): boolean => (typeof value === 'boolean' ? value : fallback);

const oneOf = <T extends string>(value: unknown, allowed: readonly T[], fallback: T): T => (
  typeof value === 'string' && (allowed as readonly string[]).includes(value) ? value as T : fallback
);

const clampTimeout = (value: unknown): number => {
  const n = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(n)) return HTTP_CHANNEL_TIMEOUT_DEFAULT_MS;
  return Math.min(HTTP_CHANNEL_TIMEOUT_MAX_MS, Math.max(HTTP_CHANNEL_TIMEOUT_MIN_MS, Math.floor(n)));
};

/** Secret names: letters, digits and underscores, starting with a letter. */
export const SECRET_NAME_PATTERN = /^[a-zA-Z][a-zA-Z0-9_]{0,23}$/;
/** HTTP header names (RFC 7230 token). */
const HEADER_NAME_PATTERN = /^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,100}$/;
/** Instance key: 8 lowercase letters and digits (`platform` included). */
export const MESSAGING_CHANNEL_KEY_PATTERN = /^[a-z0-9]{8}$/;

const normalizeHeaders = (value: unknown): HttpChannelHeader[] => (
  Array.isArray(value)
    ? value.map((item) => {
      const record = asRecord(item);
      return { name: asString(record.name).trim(), valueTemplate: asString(record.valueTemplate) };
    }).filter((header) => header.name.length > 0)
    : []
);

const normalizeLastTest = (value: unknown): MessagingChannelLastTest | null => {
  const record = asRecord(value);
  if (typeof record.at !== 'string') return null;
  return {
    at: record.at,
    ok: record.ok === true,
    status: typeof record.status === 'number' ? record.status : null,
  };
};

/** Push topic namespace: letters, digits and - _ . ~ %. */
export const PUSH_TOPIC_NAMESPACE_PATTERN = /^[a-zA-Z0-9_.~%-]{1,100}$/;

/** A stored email channel's SMTP; missing or bad fields fall back to the defaults. */
export const normalizeEmailSmtp = (value: unknown): EmailSmtpConfig => {
  const record = asRecord(value);
  const port = Number(record.port);
  return {
    host: asString(record.host).trim().slice(0, SMTP_FIELD_MAX),
    port: Number.isInteger(port) && port > 0 && port <= 65535 ? port : DEFAULT_EMAIL_SMTP.port,
    secure: asBool(record.secure, DEFAULT_EMAIL_SMTP.secure),
    user: asString(record.user).trim().slice(0, SMTP_FIELD_MAX),
    fromEmail: asString(record.fromEmail).trim().toLowerCase().slice(0, SMTP_FIELD_MAX),
    fromName: (asString(record.fromName).trim() || DEFAULT_EMAIL_SMTP.fromName).slice(0, SMTP_FIELD_MAX),
  };
};

const EMAIL_ADDRESS_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** One stored channel; null when it is not a valid channel of a known kind. */
const normalizeChannel = (value: unknown): MessagingChannelConfig | null => {
  const record = asRecord(value);
  const key = asString(record.key);
  if (!MESSAGING_CHANNEL_KEY_PATTERN.test(key)) return null;
  const base = {
    key,
    name: asString(record.name).trim() || key,
    enabled: asBool(record.enabled, true),
    lastTest: normalizeLastTest(record.lastTest),
  };
  switch (record.kind) {
    case 'IN_APP':
      return { ...base, kind: 'IN_APP' };
    case 'EMAIL':
      return { ...base, kind: 'EMAIL', smtp: normalizeEmailSmtp(record.smtp) };
    case 'PUSH': {
      const namespace = asString(record.topicNamespace).trim();
      return {
        ...base,
        kind: 'PUSH',
        topicNamespace: PUSH_TOPIC_NAMESPACE_PATTERN.test(namespace) ? namespace : DEFAULT_PUSH_TOPIC_NAMESPACE,
      };
    }
    case 'HTTP': {
      const success = asRecord(record.success);
      return {
        ...base,
        kind: 'HTTP',
        method: oneOf(record.method, HTTP_CHANNEL_METHODS, 'POST'),
        urlTemplate: asString(record.urlTemplate),
        headers: normalizeHeaders(record.headers),
        bodyFormat: oneOf(record.bodyFormat, HTTP_CHANNEL_BODY_FORMATS, 'none'),
        bodyTemplate: asString(record.bodyTemplate),
        recipientField: oneOf(record.recipientField, HTTP_CHANNEL_RECIPIENT_FIELDS, 'none'),
        success: { jsonPath: asString(success.jsonPath).trim(), equals: asString(success.equals) },
        timeoutMs: clampTimeout(record.timeoutMs),
        secretNames: Array.isArray(record.secretNames)
          ? record.secretNames.filter((name): name is string => typeof name === 'string' && SECRET_NAME_PATTERN.test(name))
          : [],
      };
    }
    default:
      return null;
  }
};

/** Whether a stored blob has the #83 shape (an instance list). Older blobs need the migration script. */
export const isPlatformMessagingConfigCurrent = (raw: unknown): boolean => (
  asRecord(raw).version === MESSAGING_CONFIG_VERSION && Array.isArray(asRecord(raw).channels)
);

const defaultKeyOf = (raw: unknown, kind: 'EMAIL' | 'PUSH', channels: readonly MessagingChannelConfig[]): string | null => {
  const key = asString(raw).trim();
  return channels.some((channel) => channel.kind === kind && channel.key === key) ? key : null;
};

/**
 * Reads a current (version 2) blob. There is always exactly one IN_APP channel, keyed
 * `platform`; a channel repeated (same kind and key) is dropped; defaults and SMS routing that
 * point at a missing or unfit channel are cleared.
 */
export const normalizePlatformMessagingConfig = (raw: unknown): PlatformMessagingConfig => {
  const record = asRecord(raw);
  const seen = new Set<string>();
  const channels: MessagingChannelConfig[] = [];
  let inApp: MessagingChannelConfig | null = null;
  for (const item of Array.isArray(record.channels) ? record.channels : []) {
    const channel = normalizeChannel(item);
    if (!channel) continue;
    if (channel.kind === 'IN_APP') {
      if (!inApp) inApp = { ...channel, key: PLATFORM_CHANNEL_KEY };
      continue;
    }
    const dispatchKey = messagingChannelKey(channel.kind, channel.key);
    if (seen.has(dispatchKey)) continue;
    seen.add(dispatchKey);
    channels.push(channel);
  }
  const fallbackInApp = DEFAULT_PLATFORM_MESSAGING_CONFIG.channels.find((channel) => channel.kind === 'IN_APP')!;
  channels.unshift(inApp ?? { ...fallbackInApp });
  const defaults = asRecord(record.defaults);
  return {
    version: MESSAGING_CONFIG_VERSION,
    channels,
    defaults: {
      email: defaultKeyOf(defaults.email, 'EMAIL', channels),
      push: defaultKeyOf(defaults.push, 'PUSH', channels),
    },
    sms: normalizeSmsRouting(record.sms, channels),
  };
};

export const httpChannelsOf = (channels: readonly MessagingChannelConfig[]): HttpChannelConfig[] => (
  channels.filter((channel): channel is HttpChannelConfig => channel.kind === 'HTTP')
);

/** An SMS channel must be an existing HTTP channel that sends to the recipient's mobile. */
export const smsChannelKeyOf = (raw: unknown, channels: readonly MessagingChannelConfig[]): string | null => {
  const key = asString(raw).trim();
  return httpChannelsOf(channels).some((channel) => channel.key === key && channel.recipientField === 'mobile') ? key : null;
};

/** Drops routes whose prefix is malformed or repeated, or whose channel cannot carry SMS. */
export const normalizeSmsRouting = (raw: unknown, channels: readonly MessagingChannelConfig[]): SmsRouting => {
  const record = asRecord(raw);
  const seen = new Set<string>();
  const prefixRoutes: SmsPrefixRoute[] = [];
  if (Array.isArray(record.prefixRoutes)) {
    for (const item of record.prefixRoutes) {
      const route = asRecord(item);
      const prefix = asString(route.prefix).trim();
      const channelKey = smsChannelKeyOf(route.channelKey, channels);
      if (!SMS_PREFIX_PATTERN.test(prefix) || !channelKey || seen.has(prefix)) continue;
      seen.add(prefix);
      prefixRoutes.push({ prefix, channelKey });
      if (prefixRoutes.length >= SMS_PREFIX_ROUTES_MAX) break;
    }
  }
  return { channelKey: smsChannelKeyOf(record.channelKey, channels), prefixRoutes };
};

/** The SMS channel key for a mobile number: the longest matching prefix route, else the default. */
export const resolveSmsChannelKey = (routing: SmsRouting, mobile: string): string | null => {
  const number = mobile.trim();
  let best: SmsPrefixRoute | null = null;
  for (const route of routing.prefixRoutes) {
    if (number.startsWith(route.prefix) && (!best || route.prefix.length > best.prefix.length)) best = route;
  }
  return best?.channelKey ?? routing.channelKey;
};

/** Dispatch key of a channel: `<KIND>:<key>`. */
export const messagingChannelKey = (kind: MessagingChannelKind, key: string): MessagingChannelKey => `${kind}:${key}`;

/** Kind and instance key of a dispatch key; null when it is not one. */
export const splitMessagingChannelKey = (channel: string): { kind: MessagingChannelKind; key: string } | null => {
  const at = channel.indexOf(':');
  if (at < 0) return null;
  const kind = channel.slice(0, at);
  const key = channel.slice(at + 1);
  if (!(MESSAGING_CHANNEL_KINDS as readonly string[]).includes(kind) || !MESSAGING_CHANNEL_KEY_PATTERN.test(key)) return null;
  return { kind: kind as MessagingChannelKind, key };
};

/** Parses a dispatch key from a request (kind case-insensitive, key lowercase). */
export const parseMessagingChannelKey = (raw: unknown): MessagingChannelKey | null => {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const at = trimmed.indexOf(':');
  if (at < 0) return null;
  const channel = `${trimmed.slice(0, at).toUpperCase()}:${trimmed.slice(at + 1).toLowerCase()}`;
  const parts = splitMessagingChannelKey(channel);
  return parts ? messagingChannelKey(parts.kind, parts.key) : null;
};

const nameError = (name: string, otherNames: readonly string[]): string | null => {
  if (!name) return 'Name is required.';
  if (name.length > MESSAGING_CHANNEL_NAME_MAX) return `Name is longer than ${MESSAGING_CHANNEL_NAME_MAX} characters.`;
  const lower = name.toLocaleLowerCase();
  if (otherNames.some((other) => other.trim().toLocaleLowerCase() === lower)) {
    return 'Another channel already has this name.';
  }
  return null;
};

export type MessagingChannelInputParse =
  | { ok: true; input: MessagingChannelInput }
  | { ok: false; error: string };

/**
 * Validates a channel create / update body. `otherNames` are the names of the other channels (the
 * name must be unique, case-insensitive). `kind` is the existing channel's kind on update; on
 * create it comes from the body, and IN_APP cannot be created.
 */
export const parseMessagingChannelInput = (
  raw: unknown,
  otherNames: readonly string[],
  existingKind: MessagingChannelKind | null,
): MessagingChannelInputParse => {
  const record = asRecord(raw);
  const kind = existingKind ?? record.kind;
  if (existingKind && record.kind !== undefined && record.kind !== existingKind) {
    return { ok: false, error: 'A channel\'s kind cannot change.' };
  }
  if (kind === 'HTTP') {
    const parsed = parseHttpChannelInput(record, otherNames);
    return parsed.ok ? { ok: true, input: { kind: 'HTTP', ...parsed.input } } : parsed;
  }
  if (kind !== 'IN_APP' && kind !== 'EMAIL' && kind !== 'PUSH') {
    return { ok: false, error: 'Kind must be EMAIL, PUSH or HTTP.' };
  }
  if (kind === 'IN_APP' && !existingKind) {
    return { ok: false, error: 'There is one in-app channel; it cannot be added.' };
  }
  const name = asString(record.name).trim();
  const error = nameError(name, otherNames);
  if (error) return { ok: false, error };
  const enabled = asBool(record.enabled, true);
  if (kind === 'IN_APP') return { ok: true, input: { kind, name, enabled } };
  if (kind === 'EMAIL') {
    const rawSmtp = asRecord(record.smtp);
    const port = rawSmtp.port === undefined ? DEFAULT_EMAIL_SMTP.port : Number(rawSmtp.port);
    if (!Number.isInteger(port) || port <= 0 || port > 65535) {
      return { ok: false, error: 'SMTP port must be a number from 1 to 65535.' };
    }
    const smtp = normalizeEmailSmtp(rawSmtp);
    if (smtp.fromEmail && !EMAIL_ADDRESS_PATTERN.test(smtp.fromEmail)) {
      return { ok: false, error: 'Enter a valid From email address.' };
    }
    if (smtp.host && !smtp.fromEmail) {
      return { ok: false, error: 'From email is required when an SMTP host is set.' };
    }
    return {
      ok: true,
      input: { kind, name, enabled, smtp, smtpPass: asString(record.smtpPass), clearPassword: record.clearPassword === true },
    };
  }
  const topicNamespace = asString(record.topicNamespace).trim() || DEFAULT_PUSH_TOPIC_NAMESPACE;
  if (!PUSH_TOPIC_NAMESPACE_PATTERN.test(topicNamespace)) {
    return { ok: false, error: 'Topic namespace may use only letters, digits and - _ . ~ %.' };
  }
  return { ok: true, input: { kind, name, enabled, topicNamespace, serviceAccountJson: asString(record.serviceAccountJson).trim() } };
};

export type HttpChannelInputParse =
  | { ok: true; input: HttpChannelInput }
  | { ok: false; error: string };

/**
 * Validates an HTTP channel create / update body. `otherNames` are the names of the other
 * channels (the name must be unique, case-insensitive).
 */
export const parseHttpChannelInput = (raw: unknown, otherNames: readonly string[]): HttpChannelInputParse => {
  const record = asRecord(raw);
  const name = asString(record.name).trim();
  const error = nameError(name, otherNames);
  if (error) return { ok: false, error };

  const method = record.method;
  if (!(HTTP_CHANNEL_METHODS as readonly unknown[]).includes(method)) {
    return { ok: false, error: 'Method must be GET, POST or PUT.' };
  }
  const urlTemplate = asString(record.urlTemplate).trim();
  if (!urlTemplate) return { ok: false, error: 'URL is required.' };
  if (urlTemplate.length > HTTP_CHANNEL_URL_MAX) return { ok: false, error: 'URL is too long.' };
  if (!/^https?:\/\//i.test(urlTemplate)) return { ok: false, error: 'URL must start with http:// or https://.' };

  const bodyFormat: HttpChannelBodyFormat = method === 'GET'
    ? 'none'
    : oneOf(record.bodyFormat, HTTP_CHANNEL_BODY_FORMATS, 'none');
  const bodyTemplate = bodyFormat === 'none' ? '' : asString(record.bodyTemplate);
  if (bodyTemplate.length > HTTP_CHANNEL_BODY_MAX) return { ok: false, error: 'Body is too long.' };

  const recipientField = record.recipientField;
  if (!(HTTP_CHANNEL_RECIPIENT_FIELDS as readonly unknown[]).includes(recipientField)) {
    return { ok: false, error: 'Recipient field must be mobile, email or none.' };
  }

  const rawHeaders = Array.isArray(record.headers) ? record.headers : [];
  if (rawHeaders.length > HTTP_CHANNEL_HEADERS_MAX) return { ok: false, error: 'Too many headers.' };
  const headers: HttpChannelHeader[] = [];
  for (const item of rawHeaders) {
    const header = asRecord(item);
    const headerName = asString(header.name).trim();
    if (!HEADER_NAME_PATTERN.test(headerName)) return { ok: false, error: `Header name "${headerName}" is not valid.` };
    headers.push({ name: headerName, valueTemplate: asString(header.valueTemplate) });
  }

  const rawSecrets = Array.isArray(record.secrets) ? record.secrets : [];
  if (rawSecrets.length > HTTP_CHANNEL_SECRETS_MAX) return { ok: false, error: 'Too many secrets.' };
  const secrets: Array<{ name: string; value: string }> = [];
  for (const item of rawSecrets) {
    const secret = asRecord(item);
    const secretName = asString(secret.name).trim();
    if (!SECRET_NAME_PATTERN.test(secretName)) {
      return { ok: false, error: `Secret name "${secretName}" must start with a letter and use only letters, digits and underscores.` };
    }
    if (secrets.some((existing) => existing.name === secretName)) {
      return { ok: false, error: `Secret "${secretName}" is listed twice.` };
    }
    secrets.push({ name: secretName, value: asString(secret.value) });
  }

  const secretNames = secrets.map((secret) => secret.name);
  const templates = [urlTemplate, bodyTemplate, ...headers.map((header) => header.valueTemplate)];
  const unknown = [...new Set(templates.flatMap((template) => findUnknownPlaceholders(template, secretNames)))];
  if (unknown.length > 0) {
    return { ok: false, error: `Unknown placeholder: ${unknown.map((placeholder) => `{${placeholder}}`).join(', ')}.` };
  }

  const success = asRecord(record.success);
  const jsonPath = asString(success.jsonPath).trim();
  if (jsonPath && !/^[A-Za-z0-9_$-]+(\.[A-Za-z0-9_$-]+)*$/.test(jsonPath)) {
    return { ok: false, error: 'Success JSON path must be dot-separated field names, for example return.status.' };
  }

  return {
    ok: true,
    input: {
      name,
      enabled: asBool(record.enabled, true),
      method: method as HttpChannelMethod,
      urlTemplate,
      headers,
      bodyFormat,
      bodyTemplate,
      recipientField: recipientField as HttpChannelRecipientField,
      success: { jsonPath, equals: jsonPath ? asString(success.equals) : '' },
      timeoutMs: clampTimeout(record.timeoutMs),
      secrets,
    },
  };
};
