import { readRuntimeSettings } from '../../config/settingsFile';

/**
 * `APPENDO_OUTBOUND_MESSAGES=0`: push and the HTTP message channels only log, even a Settings test
 * send. `appendo run-local` sets it so a production copy on a developer machine sends nothing.
 */
export const isOutboundMessagingBlocked = (): boolean => (process.env.APPENDO_OUTBOUND_MESSAGES ?? '').trim() === '0';

export const isMessagingDevelopmentLogMode = (): boolean => {
  const nodeEnv = readRuntimeSettings().nodeEnv;
  return nodeEnv === 'development' || nodeEnv === 'test';
};
