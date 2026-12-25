import { buildDefaultRuntimeSettings } from '../config/settingsFile';

const DEV_ACCESS_TOKEN_SECRET = 'dev_access_token_secret_change_me';
const DEV_REFRESH_TOKEN_SECRET = 'dev_refresh_token_secret_change_me';

/** 256 bits as text: a shorter HS256 secret can be guessed from one token. */
export const JWT_SECRET_MIN_LENGTH = 32;

export type SecuritySettings = {
  accessTokenSecret: string;
  refreshTokenSecret: string;
};

let activeSecrets: SecuritySettings = {
  accessTokenSecret: buildDefaultRuntimeSettings().accessTokenSecret,
  refreshTokenSecret: buildDefaultRuntimeSettings().refreshTokenSecret,
};

export const getAuthSecrets = (): SecuritySettings => ({ ...activeSecrets });

export const loadAuthSecrets = (secrets: SecuritySettings): void => {
  activeSecrets = {
    accessTokenSecret: secrets.accessTokenSecret.trim(),
    refreshTokenSecret: secrets.refreshTokenSecret.trim(),
  };
};

export const resetAuthSecretsForTests = (): void => {
  const defaults = buildDefaultRuntimeSettings();
  activeSecrets = {
    accessTokenSecret: defaults.accessTokenSecret,
    refreshTokenSecret: defaults.refreshTokenSecret,
  };
};

export const usesDefaultJwtSecrets = (secrets: SecuritySettings = getAuthSecrets()): boolean => (
  secrets.accessTokenSecret === DEV_ACCESS_TOKEN_SECRET
  || secrets.refreshTokenSecret === DEV_REFRESH_TOKEN_SECRET
);

/** SEC-1-1 — production must not boot with placeholder or short JWT secrets. */
export const assertJwtSecretsForBoot = (isProduction: boolean): void => {
  if (!isProduction || process.env.APPENDO_LOCAL_PROD_PUBLISH === '1') {
    return;
  }
  if (usesDefaultJwtSecrets()) {
    throw new Error(
      'Production boot blocked: configure platform JWT secrets in security settings.',
    );
  }
  const { accessTokenSecret, refreshTokenSecret } = getAuthSecrets();
  if (Math.min(accessTokenSecret.length, refreshTokenSecret.length) < JWT_SECRET_MIN_LENGTH) {
    throw new Error(
      `Production boot blocked: each platform JWT secret must be at least ${JWT_SECRET_MIN_LENGTH} characters.`,
    );
  }
};
