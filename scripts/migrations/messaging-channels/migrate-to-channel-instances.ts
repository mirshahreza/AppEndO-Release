/**
 * One-time migration for issue #83: messaging channels become instances.
 *
 *   npm run messaging:migrate-channels
 *
 * 1. The `platformMessaging` blob is rewritten from the #51 shape (`inApp`, `email`, `push`,
 *    `httpChannels`, `sms`) to version 2 (`channels[]`, `defaults`, `sms`):
 *    - in-app becomes `IN_APP:platform`, email becomes `EMAIL:platform` (the default email channel);
 *    - push becomes `PUSH:platform` (the default push channel) when it was on or had a service
 *      account; the service account moves in the vault from owner id `app` to `platform`;
 *    - every HTTP channel keeps its key, name, config and vault secrets; SMS routing is kept.
 * 2. Ledger rows in `base_user_message_dispatches` with channel `IN_APP`, `EMAIL` or `PUSH` get the
 *    instance key (`IN_APP:platform`, ...). `HTTP:<key>` rows are already instance keys.
 * 3. The old Settings → Email / SMTP section (`base_settings_sections` row `email`) moves into the
 *    default email channel (#93): host, port, encryption, user, sender; the password moves in the
 *    vault from `platform_smtp`/`app` to `platform_messaging_email`/<channel key>. When SMTP was
 *    switched off there, the email channel is switched off too (email was only logged before).
 *    The section row is then deleted.
 *
 * Safe to run twice: a blob that is already version 2 is left alone, the ledger update only
 * touches bare kind values, and step 3 runs only while the `email` section row exists. Rows already offloaded to an archive database are not changed; the
 * inbox still labels them by kind. Not wired to setup, boot or cron. Requires the control-plane
 * database.
 */
import { SETTINGS_PATH } from '../../../src/server/config/settingsFile';
import { applySecuritySettingsFromPlatformCache } from '../../../src/server/db/securitySettingsStore';
import { closeControlPlaneSequelize, getControlPlaneSequelize } from '../../../src/server/db/controlPlaneSequelize';
import { ensureCredentialVaultTable } from '../../../src/server/domain/security/credentialVault/credentialVaultSequelizeModel';
import {
  PASSWORD_PURPOSE,
  PLATFORM_MESSAGING_EMAIL_OWNER_TYPE,
  PLATFORM_MESSAGING_PUSH_OWNER_TYPE,
  PLATFORM_SETTINGS_OWNER_ID,
  deletePlatformSecret,
  getPlatformSecret,
  isBlankOrRedactedSecret,
  setPlatformSecret,
} from '../../../src/server/domain/security/credentialVault/platformSettingsVault';
import {
  getPlatformBlobSection,
  upsertPlatformBlobSection,
} from '../../../src/server/domain/settings/platformBlobSectionRepository';
import { getSettingsSectionModel } from '../../../src/server/domain/settings/settingsSequelizeModels';
import { getUserMessageDispatchModel } from '../../../src/server/domain/user-message-dispatches/userMessageDispatchSequelizeModels';
import {
  DEFAULT_PUSH_TOPIC_NAMESPACE,
  MESSAGING_BLOB_KEY,
  MESSAGING_CONFIG_VERSION,
  PLATFORM_CHANNEL_KEY,
} from '../../../src/shared/api/contracts/messaging/constants';
import {
  isPlatformMessagingConfigCurrent,
  normalizeEmailSmtp,
  normalizePlatformMessagingConfig,
} from '../../../src/shared/api/contracts/messaging/normalizers';
import { PUSH_SERVICE_ACCOUNT_PURPOSE } from '../../../src/server/services/messaging/messagingSettings';

type UnknownRecord = Record<string, unknown>;

/** Vault owner type of the old platform-wide SMTP password (removed in #93). */
const OLD_SMTP_OWNER_TYPE = 'platform_smtp';


const asRecord = (value: unknown): UnknownRecord => (
  value && typeof value === 'object' && !Array.isArray(value) ? value as UnknownRecord : {}
);

const enabledOf = (value: unknown, fallback: boolean): boolean => {
  const enabled = asRecord(value).enabled;
  return typeof enabled === 'boolean' ? enabled : fallback;
};

const migrateBlob = async (): Promise<boolean> => {
  const row = await getPlatformBlobSection(MESSAGING_BLOB_KEY);
  if (!row) {
    console.log('[messaging:migrate] No messaging settings saved; the defaults already have the new shape.');
    return false;
  }
  if (isPlatformMessagingConfigCurrent(row.value)) {
    console.log('[messaging:migrate] Messaging settings already have channel instances; left alone.');
    return false;
  }

  const old = asRecord(row.value);
  const push = asRecord(old.push);
  const pushJson = await getPlatformSecret(PLATFORM_MESSAGING_PUSH_OWNER_TYPE, PLATFORM_SETTINGS_OWNER_ID, PUSH_SERVICE_ACCOUNT_PURPOSE);
  const pushEnabled = enabledOf(push, false);
  const keepPush = pushEnabled || Boolean(pushJson);

  const channels: UnknownRecord[] = [
    { kind: 'IN_APP', key: PLATFORM_CHANNEL_KEY, name: 'In-app', enabled: enabledOf(old.inApp, true), lastTest: null },
    { kind: 'EMAIL', key: PLATFORM_CHANNEL_KEY, name: 'Email', enabled: enabledOf(old.email, true), lastTest: null },
  ];
  if (keepPush) {
    channels.push({
      kind: 'PUSH',
      key: PLATFORM_CHANNEL_KEY,
      name: 'Push',
      enabled: pushEnabled,
      topicNamespace: typeof push.topicNamespace === 'string' && push.topicNamespace.trim() ? push.topicNamespace.trim() : DEFAULT_PUSH_TOPIC_NAMESPACE,
      lastTest: null,
    });
  }
  for (const item of Array.isArray(old.httpChannels) ? old.httpChannels : []) {
    channels.push({ ...asRecord(item), kind: 'HTTP' });
  }

  const next = normalizePlatformMessagingConfig({
    version: MESSAGING_CONFIG_VERSION,
    channels,
    defaults: { email: PLATFORM_CHANNEL_KEY, push: keepPush ? PLATFORM_CHANNEL_KEY : null },
    sms: old.sms,
  });

  if (pushJson) {
    await setPlatformSecret(PLATFORM_MESSAGING_PUSH_OWNER_TYPE, PLATFORM_CHANNEL_KEY, PUSH_SERVICE_ACCOUNT_PURPOSE, pushJson);
    await deletePlatformSecret(PLATFORM_MESSAGING_PUSH_OWNER_TYPE, PLATFORM_SETTINGS_OWNER_ID, PUSH_SERVICE_ACCOUNT_PURPOSE);
    console.log('[messaging:migrate] Moved the Firebase service account to the PUSH:platform channel.');
  }
  await upsertPlatformBlobSection(MESSAGING_BLOB_KEY, next as unknown as UnknownRecord, null);
  const httpCount = next.channels.filter((channel) => channel.kind === 'HTTP').length;
  console.log(`[messaging:migrate] Messaging settings rewritten: ${next.channels.length} channels (${httpCount} HTTP), push ${keepPush ? 'kept' : 'not set up'}.`);
  return true;
};

const migrateLedger = async (): Promise<number> => {
  const model = getUserMessageDispatchModel();
  let total = 0;
  for (const kind of ['IN_APP', 'EMAIL', 'PUSH'] as const) {
    const [count] = await model.update({ channel: `${kind}:${PLATFORM_CHANNEL_KEY}` }, { where: { channel: kind } });
    total += count;
    if (count > 0) console.log(`[messaging:migrate] Ledger: ${count} ${kind} rows → ${kind}:${PLATFORM_CHANNEL_KEY}.`);
  }
  return total;
};

const migrateSmtp = async (): Promise<boolean> => {
  const model = getSettingsSectionModel();
  const row = await model.findOne({ where: { sectionKey: 'email' }, raw: true });
  if (!row) {
    console.log('[messaging:migrate] No Email / SMTP section left; nothing to move.');
    return false;
  }
  let section: UnknownRecord = {};
  try {
    section = asRecord(JSON.parse(String(row.value)));
  } catch {
    section = {};
  }
  const blob = await getPlatformBlobSection(MESSAGING_BLOB_KEY);
  const config = normalizePlatformMessagingConfig(blob && isPlatformMessagingConfigCurrent(blob.value) ? blob.value : {});
  const key = config.defaults.email
    ?? config.channels.find((channel) => channel.kind === 'EMAIL')?.key
    ?? PLATFORM_CHANNEL_KEY;
  const smtp = normalizeEmailSmtp({
    host: section.smtpHost,
    port: section.smtpPort,
    secure: section.smtpSecure,
    user: section.smtpUser,
    fromEmail: section.smtpFromEmail,
    fromName: section.smtpFromName,
  });
  const smtpEnabled = section.smtpEnabled === true;
  const existing = config.channels.find((channel) => channel.kind === 'EMAIL' && channel.key === key);
  const channel = existing?.kind === 'EMAIL'
    ? { ...existing, smtp, enabled: existing.enabled && smtpEnabled }
    : { kind: 'EMAIL' as const, key, name: 'Email', enabled: smtpEnabled, smtp, lastTest: null };
  const channels = existing
    ? config.channels.map((item) => (item === existing ? channel : item))
    : [...config.channels, channel];

  const plaintext = isBlankOrRedactedSecret(section.smtpPass) ? '' : String(section.smtpPass);
  const password = plaintext || await getPlatformSecret(OLD_SMTP_OWNER_TYPE, PLATFORM_SETTINGS_OWNER_ID, PASSWORD_PURPOSE) || '';
  if (password) {
    await setPlatformSecret(PLATFORM_MESSAGING_EMAIL_OWNER_TYPE, key, PASSWORD_PURPOSE, password);
  }
  const next = normalizePlatformMessagingConfig({ ...config, channels, defaults: { ...config.defaults, email: key } });
  await upsertPlatformBlobSection(MESSAGING_BLOB_KEY, next as unknown as UnknownRecord, null);
  await deletePlatformSecret(OLD_SMTP_OWNER_TYPE, PLATFORM_SETTINGS_OWNER_ID, PASSWORD_PURPOSE);
  await model.destroy({ where: { sectionKey: 'email' } });
  console.log(`[messaging:migrate] SMTP moved into email channel EMAIL:${key} (host ${smtp.host || 'none'}, password ${password ? 'moved' : 'none'}${smtpEnabled ? '' : ', channel switched off as SMTP was off'}).`);
  return true;
};

const main = async (): Promise<void> => {
  try {
    applySecuritySettingsFromPlatformCache(SETTINGS_PATH);
  } catch {
    // JWT-derived vault key still works from getAuthSecrets() defaults.
  }
  await getControlPlaneSequelize().authenticate();
  await ensureCredentialVaultTable();
  try {
    const blob = await migrateBlob();
    const rows = await migrateLedger();
    const smtp = await migrateSmtp();
    console.log(`[messaging:migrate] Done (settings ${blob ? 'migrated' : 'unchanged'}, ${rows} ledger rows, SMTP ${smtp ? 'moved' : 'unchanged'}). Restart the server so it reloads the settings.`);
  } finally {
    await closeControlPlaneSequelize();
  }
};

main().catch((error: unknown) => {
  console.error('[messaging:migrate] Failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});
