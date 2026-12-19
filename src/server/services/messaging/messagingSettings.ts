import { randomBytes } from 'node:crypto';

import { logger } from '../../../core/logging/Logger';
import {
  DEFAULT_PLATFORM_MESSAGING_CONFIG,
  MESSAGING_BLOB_KEY,
  MESSAGING_CHANNEL_KEY_LENGTH,
  MESSAGING_CHANNELS_MAX,
  PLATFORM_CHANNEL_KEY,
  SMS_PREFIX_ROUTES_MAX,
} from '../../../shared/api/contracts/messaging/constants';
import {
  isPlatformMessagingConfigCurrent,
  messagingChannelKey,
  normalizePlatformMessagingConfig,
  normalizeSmsRouting,
  splitMessagingChannelKey,
} from '../../../shared/api/contracts/messaging/normalizers';
import type {
  EmailChannelConfig,
  HttpChannelConfig,
  HttpChannelInput,
  MessagingChannelConfig,
  MessagingChannelInput,
  MessagingChannelKey,
  MessagingChannelKind,
  MessagingChannelLastTest,
  MessagingChannelView,
  MessagingDefaultsUpdate,
  MessagingSettingsView,
  PlatformMessagingConfig,
  PushCredentialSummary,
} from '../../../shared/api/contracts/messaging/types';
import {
  PASSWORD_PURPOSE,
  PLATFORM_MESSAGING_EMAIL_OWNER_TYPE,
  PLATFORM_MESSAGING_HTTP_OWNER_TYPE,
  PLATFORM_MESSAGING_PUSH_OWNER_TYPE,
  deletePlatformSecret,
  deletePlatformSecretsForOwner,
  getPlatformSecret,
  setPlatformSecret,
} from '../../domain/security/credentialVault/platformSettingsVault';
import { getCachedPlatformBlob, replaceCachedPlatformBlob } from '../settings/platformSettingsCache';

/** Vault purpose of a PUSH channel's Firebase service account (owner id = channel key). */
export const PUSH_SERVICE_ACCOUNT_PURPOSE = 'service_account_json';

export class MessagingSettingsError extends Error {
  constructor(readonly code: string, readonly status: number, message: string) {
    super(message);
    this.name = 'MessagingSettingsError';
  }
}

let warnedOutdatedBlob = false;

/**
 * Current messaging settings (defaults when none were saved). A blob saved before #83 is not read:
 * until `npm run messaging:migrate-channels` runs, the defaults apply and a warning is logged once.
 */
export const readMessagingConfig = (): PlatformMessagingConfig => {
  const cached = getCachedPlatformBlob(MESSAGING_BLOB_KEY);
  if (cached && isPlatformMessagingConfigCurrent(cached)) {
    return normalizePlatformMessagingConfig(cached);
  }
  if (cached && !warnedOutdatedBlob) {
    warnedOutdatedBlob = true;
    logger.warn('MessagingSettings', 'Messaging settings were saved before channel instances (#83); run `npm run messaging:migrate-channels`. Using defaults until then.');
  }
  return normalizePlatformMessagingConfig(DEFAULT_PLATFORM_MESSAGING_CONFIG);
};

const saveMessagingConfig = async (config: PlatformMessagingConfig, actorId: number | null): Promise<void> => {
  const normalized = normalizePlatformMessagingConfig(config);
  await replaceCachedPlatformBlob(MESSAGING_BLOB_KEY, normalized as unknown as Record<string, unknown>, actorId);
};

// --- Lookup ---

export const findMessagingChannel = (kind: MessagingChannelKind, key: string): MessagingChannelConfig | undefined => (
  readMessagingConfig().channels.find((channel) => channel.kind === kind && channel.key === key)
);

/** The channel a dispatch key names (`<KIND>:<key>`), if it exists. */
export const findMessagingChannelByDispatchKey = (channel: string): MessagingChannelConfig | undefined => {
  const parts = splitMessagingChannelKey(channel);
  return parts ? findMessagingChannel(parts.kind, parts.key) : undefined;
};

export const findHttpChannel = (key: string): HttpChannelConfig | undefined => {
  const channel = findMessagingChannel('HTTP', key);
  return channel?.kind === 'HTTP' ? channel : undefined;
};

/** The default channel of a kind for automated sends (EMAIL, PUSH), if one is set. */
export const findDefaultMessagingChannel = (kind: 'EMAIL' | 'PUSH'): MessagingChannelConfig | undefined => {
  const config = readMessagingConfig();
  const key = kind === 'EMAIL' ? config.defaults.email : config.defaults.push;
  return key ? config.channels.find((channel) => channel.kind === kind && channel.key === key) : undefined;
};

/** Names of the other channels (for the unique-name check). */
export const otherMessagingChannelNames = (except: MessagingChannelKey | null): string[] => (
  readMessagingConfig().channels
    .filter((channel) => messagingChannelKey(channel.kind, channel.key) !== except)
    .map((channel) => channel.name)
);

export const findEmailChannel = (key: string): EmailChannelConfig | undefined => {
  const channel = findMessagingChannel('EMAIL', key);
  return channel?.kind === 'EMAIL' ? channel : undefined;
};

// --- Email channel SMTP password, one per EMAIL channel ---

export const readEmailSmtpPassword = async (channelKey: string): Promise<string> => (
  await getPlatformSecret(PLATFORM_MESSAGING_EMAIL_OWNER_TYPE, channelKey, PASSWORD_PURPOSE) ?? ''
);

// --- Push credential (Firebase service account JSON), one per PUSH channel ---

type ServiceAccount = { project_id: string; client_email: string; private_key: string };

/** Validates a Firebase service account JSON and returns its parsed form. */
export const parseServiceAccountJson = (raw: string): ServiceAccount => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new MessagingSettingsError('PUSH_CREDENTIAL_INVALID', 400, 'The service account is not valid JSON.');
  }
  const record = (parsed && typeof parsed === 'object' ? parsed : {}) as Record<string, unknown>;
  const fields = ['project_id', 'client_email', 'private_key'] as const;
  for (const field of fields) {
    if (typeof record[field] !== 'string' || !(record[field] as string).trim()) {
      throw new MessagingSettingsError('PUSH_CREDENTIAL_INVALID', 400, `The service account JSON has no "${field}".`);
    }
  }
  return record as unknown as ServiceAccount;
};

export const readPushServiceAccountJson = (channelKey: string): Promise<string | null> => (
  getPlatformSecret(PLATFORM_MESSAGING_PUSH_OWNER_TYPE, channelKey, PUSH_SERVICE_ACCOUNT_PURPOSE)
);

const summarizePushCredential = async (channelKey: string): Promise<PushCredentialSummary> => {
  const raw = await readPushServiceAccountJson(channelKey);
  if (!raw) return { configured: false, projectId: null, clientEmail: null };
  try {
    const account = parseServiceAccountJson(raw);
    return { configured: true, projectId: account.project_id, clientEmail: account.client_email };
  } catch {
    return { configured: false, projectId: null, clientEmail: null };
  }
};

// --- HTTP channel secrets ---

/** Vault purpose of one channel secret (purposes are lowercase slugs, secret names are not). */
const httpSecretPurpose = (name: string): string => `secret_${Buffer.from(name, 'utf8').toString('hex')}`;

export const readHttpChannelSecrets = async (channel: HttpChannelConfig): Promise<Record<string, string>> => {
  const entries = await Promise.all(channel.secretNames.map(async (name) => (
    [name, await getPlatformSecret(PLATFORM_MESSAGING_HTTP_OWNER_TYPE, channel.key, httpSecretPurpose(name))] as const
  )));
  const secrets: Record<string, string> = {};
  for (const [name, value] of entries) {
    if (value) secrets[name] = value;
  }
  return secrets;
};

const writeHttpChannelSecrets = async (
  key: string,
  previousNames: readonly string[],
  secrets: HttpChannelInput['secrets'],
): Promise<void> => {
  const kept = new Set(secrets.map((secret) => secret.name));
  for (const name of previousNames) {
    if (!kept.has(name)) {
      await deletePlatformSecret(PLATFORM_MESSAGING_HTTP_OWNER_TYPE, key, httpSecretPurpose(name));
    }
  }
  for (const secret of secrets) {
    if (secret.value) {
      await setPlatformSecret(PLATFORM_MESSAGING_HTTP_OWNER_TYPE, key, httpSecretPurpose(secret.name), secret.value);
    }
  }
};

// --- Views ---

const toChannelView = async (channel: MessagingChannelConfig): Promise<MessagingChannelView> => {
  switch (channel.kind) {
    case 'IN_APP':
      return channel;
    case 'EMAIL':
      return {
        ...channel,
        smtpConfigured: channel.smtp.host.length > 0,
        hasPassword: Boolean(await readEmailSmtpPassword(channel.key)),
      };
    case 'PUSH':
      return { ...channel, credential: await summarizePushCredential(channel.key) };
    case 'HTTP': {
      const stored = await readHttpChannelSecrets(channel);
      return { ...channel, secrets: channel.secretNames.map((name) => ({ name, hasValue: Boolean(stored[name]) })) };
    }
  }
};

export const getMessagingChannelView = (channel: MessagingChannelConfig): Promise<MessagingChannelView> => toChannelView(channel);

export const getMessagingSettingsView = async (): Promise<MessagingSettingsView> => {
  const config = readMessagingConfig();
  return {
    channels: await Promise.all(config.channels.map((channel) => toChannelView(channel))),
    defaults: config.defaults,
    sms: config.sms,
  };
};

// --- Changes ---

/** Sets the default EMAIL / PUSH channel and the SMS routing. */
export const updateMessagingDefaults = async (update: MessagingDefaultsUpdate, actorId: number | null): Promise<void> => {
  const config = readMessagingConfig();
  const pick = (raw: string | undefined, kind: 'EMAIL' | 'PUSH', current: string | null): string | null => {
    if (raw === undefined) return current;
    const key = raw.trim();
    if (!key) return null;
    if (!config.channels.some((channel) => channel.kind === kind && channel.key === key)) {
      throw new MessagingSettingsError('DEFAULT_CHANNEL_INVALID', 400, `The default ${kind === 'EMAIL' ? 'email' : 'push'} channel does not exist.`);
    }
    return key;
  };
  const defaults = {
    email: pick(update.defaultEmail, 'EMAIL', config.defaults.email),
    push: pick(update.defaultPush, 'PUSH', config.defaults.push),
  };
  let sms = config.sms;
  if (update.sms !== undefined) {
    sms = normalizeSmsRouting(update.sms, config.channels);
    const asked = [update.sms.channelKey, ...update.sms.prefixRoutes.map((route) => route.channelKey)].filter((key) => key.trim());
    const kept = [sms.channelKey, ...sms.prefixRoutes.map((route) => route.channelKey)];
    if (asked.length !== kept.filter(Boolean).length) {
      throw new MessagingSettingsError(
        'SMS_ROUTING_INVALID',
        400,
        `Every SMS channel must be an HTTP channel that sends to the recipient's mobile, each prefix 1–8 digits (an optional +) and used once, at most ${SMS_PREFIX_ROUTES_MAX} prefixes.`,
      );
    }
  }
  await saveMessagingConfig({ ...config, defaults, sms }, actorId);
};

const newChannelKey = (existing: readonly MessagingChannelConfig[]): string => {
  const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
  for (;;) {
    const bytes = randomBytes(MESSAGING_CHANNEL_KEY_LENGTH);
    const key = [...bytes].map((byte) => alphabet[byte % alphabet.length]).join('');
    if (!existing.some((channel) => channel.key === key)) return key;
  }
};

const fromInput = (key: string, input: MessagingChannelInput, lastTest: MessagingChannelLastTest | null): MessagingChannelConfig => {
  const base = { key, name: input.name, enabled: input.enabled, lastTest };
  switch (input.kind) {
    case 'IN_APP':
      return { ...base, kind: 'IN_APP' };
    case 'EMAIL':
      return { ...base, kind: 'EMAIL', smtp: input.smtp };
    case 'PUSH':
      return { ...base, kind: 'PUSH', topicNamespace: input.topicNamespace };
    case 'HTTP':
      return {
        ...base,
        kind: 'HTTP',
        method: input.method,
        urlTemplate: input.urlTemplate,
        headers: input.headers,
        bodyFormat: input.bodyFormat,
        bodyTemplate: input.bodyTemplate,
        recipientField: input.recipientField,
        success: input.success,
        timeoutMs: input.timeoutMs,
        secretNames: input.secrets.map((secret) => secret.name),
      };
  }
};

/** Stores the channel's secrets (SMTP password, PUSH service account, HTTP secrets) in the vault. */
const writeChannelSecrets = async (input: MessagingChannelInput, key: string, previous: MessagingChannelConfig | null): Promise<void> => {
  if (input.kind === 'EMAIL') {
    if (input.smtpPass) {
      await setPlatformSecret(PLATFORM_MESSAGING_EMAIL_OWNER_TYPE, key, PASSWORD_PURPOSE, input.smtpPass);
    } else if (input.clearPassword) {
      await deletePlatformSecret(PLATFORM_MESSAGING_EMAIL_OWNER_TYPE, key, PASSWORD_PURPOSE);
    }
  }
  if (input.kind === 'PUSH' && input.serviceAccountJson) {
    parseServiceAccountJson(input.serviceAccountJson);
    await setPlatformSecret(PLATFORM_MESSAGING_PUSH_OWNER_TYPE, key, PUSH_SERVICE_ACCOUNT_PURPOSE, input.serviceAccountJson);
  }
  if (input.kind === 'HTTP') {
    await writeHttpChannelSecrets(key, previous?.kind === 'HTTP' ? previous.secretNames : [], input.secrets);
  }
};

const notFound = (): MessagingSettingsError => new MessagingSettingsError('CHANNEL_NOT_FOUND', 404, 'Channel not found.');

/**
 * Adds a channel. The first EMAIL or PUSH channel becomes that kind's default.
 */
export const createMessagingChannel = async (input: MessagingChannelInput, actorId: number | null): Promise<MessagingChannelView> => {
  const config = readMessagingConfig();
  if (input.kind === 'IN_APP') {
    throw new MessagingSettingsError('CHANNEL_INVALID', 400, 'There is one in-app channel; it cannot be added.');
  }
  if (config.channels.length >= MESSAGING_CHANNELS_MAX) {
    throw new MessagingSettingsError('CHANNELS_LIMIT', 400, `At most ${MESSAGING_CHANNELS_MAX} channels.`);
  }
  if (input.kind === 'PUSH' && input.serviceAccountJson) {
    parseServiceAccountJson(input.serviceAccountJson);
  }
  const key = newChannelKey(config.channels);
  const channel = fromInput(key, input, null);
  await writeChannelSecrets(input, key, null);
  const defaults = {
    email: config.defaults.email ?? (input.kind === 'EMAIL' ? key : null),
    push: config.defaults.push ?? (input.kind === 'PUSH' ? key : null),
  };
  await saveMessagingConfig({ ...config, channels: [...config.channels, channel], defaults }, actorId);
  return getMessagingChannelView(channel);
};

export const updateMessagingChannel = async (
  kind: MessagingChannelKind,
  key: string,
  input: MessagingChannelInput,
  actorId: number | null,
): Promise<MessagingChannelView> => {
  const config = readMessagingConfig();
  const current = config.channels.find((channel) => channel.kind === kind && channel.key === key);
  if (!current || input.kind !== kind) throw notFound();
  const channel = fromInput(key, input, current.lastTest);
  await writeChannelSecrets(input, key, current);
  await saveMessagingConfig({
    ...config,
    channels: config.channels.map((existing) => (existing === current ? channel : existing)),
  }, actorId);
  return getMessagingChannelView(channel);
};

/** Deletes a channel and its vault secrets; defaults and SMS routes that used it are cleared. */
export const deleteMessagingChannel = async (kind: MessagingChannelKind, key: string, actorId: number | null): Promise<void> => {
  const config = readMessagingConfig();
  const current = config.channels.find((channel) => channel.kind === kind && channel.key === key);
  if (!current) throw notFound();
  if (kind === 'IN_APP') {
    throw new MessagingSettingsError('CHANNEL_NOT_DELETABLE', 400, 'The in-app channel cannot be deleted; switch it off instead.');
  }
  if (kind === 'EMAIL') await deletePlatformSecretsForOwner(PLATFORM_MESSAGING_EMAIL_OWNER_TYPE, key);
  if (kind === 'PUSH') await deletePlatformSecretsForOwner(PLATFORM_MESSAGING_PUSH_OWNER_TYPE, key);
  if (kind === 'HTTP') await deletePlatformSecretsForOwner(PLATFORM_MESSAGING_HTTP_OWNER_TYPE, key);
  await saveMessagingConfig({
    ...config,
    channels: config.channels.filter((channel) => channel !== current),
  }, actorId);
};

export const recordMessagingChannelTest = async (
  kind: MessagingChannelKind,
  key: string,
  lastTest: MessagingChannelLastTest,
  actorId: number | null,
): Promise<void> => {
  const config = readMessagingConfig();
  if (!config.channels.some((channel) => channel.kind === kind && channel.key === key)) return;
  await saveMessagingConfig({
    ...config,
    channels: config.channels.map((channel) => (channel.kind === kind && channel.key === key ? { ...channel, lastTest } : channel)),
  }, actorId);
};

/**
 * Install wizard email step: puts the SMTP into the default email channel (creating "Email" when
 * there is none), switches it on and keeps it the default. An empty password keeps the stored one.
 */
export const saveDefaultEmailChannelSmtp = async (
  smtp: EmailChannelConfig['smtp'],
  smtpPass: string,
  actorId: number | null,
): Promise<EmailChannelConfig> => {
  const config = readMessagingConfig();
  const current = findDefaultMessagingChannel('EMAIL');
  const key = current?.key ?? (config.channels.some((channel) => channel.kind === 'EMAIL' && channel.key === PLATFORM_CHANNEL_KEY) ? newChannelKey(config.channels) : PLATFORM_CHANNEL_KEY);
  const channel: EmailChannelConfig = current?.kind === 'EMAIL'
    ? { ...current, enabled: true, smtp }
    : { kind: 'EMAIL', key, name: 'Email', enabled: true, smtp, lastTest: null };
  if (smtpPass) {
    await setPlatformSecret(PLATFORM_MESSAGING_EMAIL_OWNER_TYPE, key, PASSWORD_PURPOSE, smtpPass);
  }
  const channels = current
    ? config.channels.map((existing) => (existing === current ? channel : existing))
    : [...config.channels, channel];
  await saveMessagingConfig({ ...config, channels, defaults: { ...config.defaults, email: key } }, actorId);
  return channel;
};
