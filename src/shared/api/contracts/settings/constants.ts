import type { AppSettings } from './types';
import { DEFAULT_PWA_SETTINGS } from './pwa';
import { DEFAULT_DATA_RETENTION } from './dataRetention';
import { parseLogRetentionSettings } from './retention';

export const DEFAULT_SETTINGS: AppSettings = {
  serverFunctionVmMode: 'v20.x',
  serverFunctionRamAllocation: 128,
  serverFunctionTimeout: 15000,
  serverFunctionAutoLogging: true,
  dataApiListIncludeCountEnabled: true,
  dataApiListCacheDefaultEnabled: false,
  dataApiListCacheDefaultTtlMs: 60_000,
  logRetentionDays: 30,
  logRetention: parseLogRetentionSettings(undefined, 30),
  dataRetention: { ...DEFAULT_DATA_RETENTION },
  logViewerLimit: 1000,
  logDbPersistMinLevel: 'INFO',
  logDbBatchSize: 50,
  logDbFlushIntervalMs: 100,
  logDbMaxQueueSize: 5000,
  logLevelInfoEnabled: true,
  logLevelWarnEnabled: true,
  logLevelErrorEnabled: true,
  logLevelDebugEnabled: true,
  authAllowUsername: true,
  authAllowEmail: true,
  authAllowMobile: false,
  // Dev posture: keep false — enforced on boot via M0_DEV_SIMPLE_AUTH_PRESET (see m0DevAuthPreset.ts).
  authOtpEnabled: false,
  authOtpChannelEmail: true,
  authOtpChannelSms: false,
  authOtpExpirySeconds: 300,
  authOtpMaxAttempts: 5,
  authEmailVerifyEnabled: false,
  authEmailVerifyRequired: false,
  authMobileVerifyEnabled: false,
  authMobileVerifyRequired: false,
  authLockoutEnabled: true,
  authLockoutMaxFailures: 5,
  authLockoutWindowSeconds: 900,
  authRegistrationEnabled: false,
  authRegistrationRequireTerms: false,
  /** Empty: a self-registered account gets no role until an admin assigns one. */
  authRegistrationDefaultRole: '',
  developerToolbar: false,
  pwa: { ...DEFAULT_PWA_SETTINGS },
};
