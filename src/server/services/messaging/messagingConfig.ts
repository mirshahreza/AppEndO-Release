import fs from 'node:fs';
import path from 'node:path';

import { readRuntimeSettings, readSettingsObject, SETTINGS_PATH } from '../../config/settingsFile';

export type SmsDeliveryMode = 'file' | 'gateway';

export type SmsGatewaySettings = {
  /** Named SMS service (private-vertical / platform picks by name). Default `file` = append-only outbox log. */
  serviceName: string;
  mode: SmsDeliveryMode;
  enabled: boolean;
  /** Legacy-style URL prefix; gateway URL is built as `${gatewayUrl}&port=${port}&destination=${to}&content=${message}`. */
  gatewayUrl: string;
  /** NDJSON outbox when mode is `file` (or gateway is unavailable). */
  fileLogPath: string;
};

type PushGatewaySettings = {
  enabled: boolean;
  /** Service account JSON file path (Firebase Admin). */
  credentialsPath: string;
  /** FCM topic namespace prefix (the primary product's legacy namespace by default). */
  topicNamespace: string;
};

const DEFAULT_SMS_SERVICE_NAME = 'file';
const DEFAULT_SMS_FILE_LOG = path.join('logs', 'sms-outbox.ndjson');

const parseBool = (value: unknown, fallback: boolean): boolean => {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    const n = value.trim().toLowerCase();
    if (['1', 'true', 'yes', 'on'].includes(n)) return true;
    if (['0', 'false', 'no', 'off'].includes(n)) return false;
  }
  return fallback;
};

const readMessagingSettingsBlob = (): Record<string, unknown> => {
  const settings = readSettingsObject(SETTINGS_PATH);
  const messaging = settings.messaging;
  if (messaging && typeof messaging === 'object' && !Array.isArray(messaging)) {
    return messaging as Record<string, unknown>;
  }
  return {};
};

const defaultFirebaseCredentialsPath = (): string => {
  const fromEnv = (process.env.MESSAGING_FIREBASE_CREDENTIALS_PATH ?? '').trim();
  if (fromEnv) return fromEnv;
  let legacyDefault = '';
  // appendo-package:private-vertical:start
  legacyDefault = path.join(
    'C:',
    'Workspace',
    'Projects',
    'VerticalProductSite',
    'VerticalProductSite',
    'members-echosystem-firebase.json',
  );
  // appendo-package:private-vertical:end
  return legacyDefault && fs.existsSync(legacyDefault) ? legacyDefault : '';
};

const resolveSmsServiceName = (blob: Record<string, unknown>): string => {
  const fromEnv = (process.env.SMS_SERVICE_NAME ?? '').trim();
  if (fromEnv) return fromEnv;
  const fromSettings = typeof blob.smsServiceName === 'string' ? blob.smsServiceName.trim() : '';
  return fromSettings || DEFAULT_SMS_SERVICE_NAME;
};

const resolveSmsFileLogPath = (blob: Record<string, unknown>): string => {
  const fromEnv = (process.env.SMS_FILE_LOG_PATH ?? '').trim();
  if (fromEnv) return path.isAbsolute(fromEnv) ? fromEnv : path.resolve(process.cwd(), fromEnv);
  const fromSettings = typeof blob.smsFileLogPath === 'string' ? blob.smsFileLogPath.trim() : '';
  const relative = fromSettings || DEFAULT_SMS_FILE_LOG;
  return path.isAbsolute(relative) ? relative : path.resolve(process.cwd(), relative);
};

export const readSmsGatewaySettings = async (): Promise<SmsGatewaySettings> => {
  const blob = readMessagingSettingsBlob();
  const serviceName = resolveSmsServiceName(blob);
  const gatewayUrl = (process.env.SMS_GATEWAY_URL ?? (typeof blob.smsGatewayUrl === 'string' ? blob.smsGatewayUrl : '')).trim();
  const envEnabled = parseBool(process.env.SMS_ENABLED, Boolean(gatewayUrl));
  const settingsEnabled = parseBool(blob.smsEnabled, envEnabled);
  const wantsGateway = serviceName.toLowerCase() !== 'file' && settingsEnabled && Boolean(gatewayUrl);
  return {
    serviceName,
    mode: wantsGateway ? 'gateway' : 'file',
    enabled: wantsGateway,
    gatewayUrl,
    fileLogPath: resolveSmsFileLogPath(blob),
  };
};

export const readPushGatewaySettings = (): PushGatewaySettings => {
  const credentialsPath = (
    (process.env.MESSAGING_FIREBASE_CREDENTIALS_PATH ?? '').trim()
    || defaultFirebaseCredentialsPath()
  );
  let defaultTopicNamespace = 'appendo';
  // appendo-package:private-vertical:start
  defaultTopicNamespace = 'private-vertical';
  // appendo-package:private-vertical:end
  const topicNamespace = (process.env.MESSAGING_PUSH_TOPIC_NAMESPACE ?? '').trim() || defaultTopicNamespace;
  const enabled = parseBool(process.env.PUSH_ENABLED, Boolean(credentialsPath));
  return {
    enabled: enabled && Boolean(credentialsPath),
    credentialsPath,
    topicNamespace,
  };
};

export const isMessagingDevelopmentLogMode = (): boolean => {
  const nodeEnv = readRuntimeSettings().nodeEnv;
  return nodeEnv === 'development' || nodeEnv === 'test';
};
