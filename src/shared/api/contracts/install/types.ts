import type { NodeCapability } from '../../../nodeCapabilities';
import type { ControlPlaneProviderId } from './controlPlaneProviders';

export type { NodeCapability };

export type InstallHealthStatus = 'pass' | 'fail' | 'skip';

export type InstallHealthCheck = {
  id: 'db' | 'redis' | 'scheduler' | 'api';
  label: string;
  status: InstallHealthStatus;
  message: string;
};

export type InstallEnvVarGuide = {
  key: string;
  value: string;
  note: string;
};

import type { CacheDriver } from '../cache/types';

export type InstallCachePayload = {
  driver: CacheDriver;
  redis?: InstallRedisPayload;
};

export type InstallSettingsPublic = {
  pending: boolean;
  completed: boolean;
  completedAt?: string;
  capabilities?: NodeCapability[];
  nodeName?: string;
  overrideExistingObjects?: boolean;
  databaseInitialized?: boolean;
  emailConfigured?: boolean;
  seedSampleData?: boolean;
};

export const INSTALL_WIZARD_API_VERSION = 2;

/** Carries the token from the server console (#327, L12). */
export const INSTALL_SETUP_TOKEN_HEADER = 'x-appendo-setup-token';

export type InstallStatusResponse = {
  success: true;
  apiVersion: number;
  /** This browser must send the setup token first; until then only the gate fields are here. */
  setupTokenRequired?: boolean;
  install: InstallSettingsPublic;
  defaultDatabase?: {
    provider: ControlPlaneProviderId;
    host: string;
    port: number;
    database: string;
    username: string;
    hasPassword: boolean;
    encrypt?: boolean;
    trustServerCertificate?: boolean;
  };
  defaultCache?: {
    driver: CacheDriver;
    redis?: {
      host: string;
      port: number;
      hasPassword: boolean;
      dbIndex: number;
    };
  };
  defaultEmail?: {
    smtpHost: string;
    smtpPort: number;
    smtpUser: string;
    hasPassword: boolean;
    smtpFromEmail: string;
    smtpFromName: string;
    smtpSecure: boolean;
  };
};

export type InstallDatabasePayload = {
  provider: ControlPlaneProviderId;
  host: string;
  port: number;
  database: string;
  username: string;
  password: string;
  encrypt?: boolean;
  trustServerCertificate?: boolean;
  overrideExistingObjects?: boolean;
  seedSampleData?: boolean;
};

export type InstallEmailPayload = {
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpPass: string;
  smtpFromEmail: string;
  smtpFromName: string;
  smtpSecure: boolean;
  /** Install wizard only: save settings without verifying SMTP connectivity. */
  skipVerification?: boolean;
};

export type InstallAdminPayload = {
  username: string;
  email: string;
  password: string;
  confirmPassword: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
  profileImageBody?: string | null;
  profileImageBodyXs?: string | null;
  profileImageMime?: string | null;
};

export type InstallCapabilitiesPayload = {
  capabilities: NodeCapability[];
  nodeName: string;
};

export type InstallRedisPayload = {
  host: string;
  port: number;
  password?: string;
  dbIndex?: number;
};

type InstallHealthChecksResponse = {
  success: true;
  checks: InstallHealthCheck[];
  allPassed: boolean;
};

type InstallCapabilitiesGuideResponse = {
  success: true;
  capabilities: NodeCapability[];
  nodeName: string;
  envVars: InstallEnvVarGuide[];
};

export const INSTALL_COMPLETE_REDIRECT_PATH = '/us/studio' as const;

type InstallCompleteResponse = {
  success: true;
  message: string;
  redirectTo: string;
  restartRequired: boolean;
};
