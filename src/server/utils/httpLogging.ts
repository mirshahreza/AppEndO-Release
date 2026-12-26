import type { Request } from 'express';
import { LogLevel, type MethodLogConfig } from '../../core/logging/Logger';
import { joinRoutePaths } from './systemApiRoutes';

export const parseLogLevel = (value: unknown): LogLevel => {
  const normalized = String(value || '').toUpperCase();
  if (normalized === LogLevel.ERROR) return LogLevel.ERROR;
  if (normalized === LogLevel.WARN) return LogLevel.WARN;
  if (normalized === LogLevel.INFO) return LogLevel.INFO;
  return LogLevel.DEBUG;
};

export const resolveHttpMethodLogId = (req: Request): string => {
  const method = String(req.method || 'GET').toUpperCase();
  const route = req as Request & { route?: { path?: string } };
  const routePath = typeof route.route?.path === 'string'
    ? joinRoutePaths(req.baseUrl || '', route.route.path)
    : (req.originalUrl.split('?')[0] || req.path || '/');
  return `HTTP ${method} ${routePath}`;
};

const LOG_SANITIZE_MAX_TEXT_BYTES = 4096;
const LOG_SANITIZE_MAX_DEPTH = 10;
/** #327 — a request is logged with this many values; walking a large body took longer than reading it. */
const LOG_REQUEST_MAX_VALUES = 2_000;

const REDACTED = '[REDACTED]';

/**
 * #327 L10 — by pattern, so a new field such as `giteaAccessToken` is masked without anyone listing it.
 * Compared with the name in lower case and without separators.
 */
const SENSITIVE_NAME = new RegExp([
  'passw(or)?d', 'passphrase', 'passcode', 'pwd', 'secret', 'token', 'apikey', 'accesskey', 'privatekey', 'masterkey',
  'signingkey', 'credential', 'cipher', 'connectionstring', 'authorization', 'cookie', 'signature', 'recoverycode',
  'otp(code|hash)?$', '^otp', 'jwt', 'csrf', 'smtppass$', '^pass$', '^pin(code)?$', 'verificationcode',
].join('|'));
/** Counts and switches, for example `maxTokens: 4096` or `hasClientSecret: true`: they hold no secret. */
const NUMERIC_SECRET_NAME = /^otp|otp(code)?$|pin(code)?$|passcode|verificationcode/;

const normalizeName = (key: string): string => key.toLowerCase().replace(/[^a-z0-9]/g, '');

const isSensitiveField = (key: string, value: unknown): boolean => {
  const name = normalizeName(key);
  if (!SENSITIVE_NAME.test(name) || value === null || value === undefined || typeof value === 'boolean') return false;
  return typeof value === 'number' ? NUMERIC_SECRET_NAME.test(name) : true;
};

/** Secrets inside a longer text: a link with a token, a bearer header, a connection string. */
export const redactSecretsInText = (text: string): string => text
  .replace(/([?&](?:[\w.-]{0,60}(?:token|secret|passw(?:or)?d|pwd|api[_-]?key|signature|credential)[\w.-]{0,60}|sig|code|state|otp)=)[^&#\s"'<>]+/gi, `$1${REDACTED}`)
  .replace(/("[^"]*(?:token|secret|passw(?:or)?d|api[_-]?key|otp)[^"]*"\s*:\s*)"(?:[^"\\]|\\.)*"/gi, `$1"${REDACTED}"`)
  .replace(/\b(Bearer|Basic)\s+[\w.~+/-]{8,}=*/gi, `$1 ${REDACTED}`)
  .replace(/\b(password|pwd)\s*=\s*[^;\s"'&]+/gi, `$1=${REDACTED}`)
  .replace(/(\b[a-z][a-z0-9+.-]{0,20}:\/\/[^\s:/@]*:)[^\s@/]+@/gi, `$1${REDACTED}@`);

type PayloadSanitizeStats = {
  removedBinaryFields: number;
  removedLargeTextFields: number;
  removedCircularFields: number;
  removedDeepFields: number;
  redactedSensitiveFields: number;
  removedExcessFields: number;
};

const isSerializedBufferObject = (value: unknown): boolean => {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return record.type === 'Buffer' && Array.isArray(record.data);
};

const isBinaryLike = (value: unknown): boolean => {
  if (value === null || value === undefined) return false;
  if (Buffer.isBuffer(value)) return true;
  if (value instanceof ArrayBuffer) return true;
  if (ArrayBuffer.isView(value)) return true;
  if (isSerializedBufferObject(value)) return true;
  return false;
};

const sanitizePayloadValue = (
  value: unknown,
  stats: PayloadSanitizeStats,
  seen: WeakSet<object>,
  depth: number,
  budget: { left: number },
): unknown | undefined => {
  if (value === null || value === undefined) return value;

  if (isBinaryLike(value)) {
    stats.removedBinaryFields += 1;
    return undefined;
  }

  const valueType = typeof value;
  if (valueType === 'string') {
    if (Buffer.byteLength(value as string, 'utf8') > LOG_SANITIZE_MAX_TEXT_BYTES) {
      stats.removedLargeTextFields += 1;
      return undefined;
    }
    return redactSecretsInText(value as string);
  }

  if (valueType === 'number' || valueType === 'boolean' || valueType === 'bigint') {
    return value;
  }

  if (valueType !== 'object') {
    return String(value);
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  const obj = value as object;
  if (seen.has(obj)) {
    stats.removedCircularFields += 1;
    return undefined;
  }

  if (depth >= LOG_SANITIZE_MAX_DEPTH) {
    stats.removedDeepFields += 1;
    return undefined;
  }

  seen.add(obj);
  try {
    if (Array.isArray(value)) {
      const outputArray: unknown[] = [];
      for (const [index, item] of value.entries()) {
        if (budget.left <= 0) {
          stats.removedExcessFields += value.length - index;
          break;
        }
        budget.left -= 1;
        const sanitizedItem = sanitizePayloadValue(item, stats, seen, depth + 1, budget);
        if (sanitizedItem !== undefined) {
          outputArray.push(sanitizedItem);
        }
      }
      return outputArray;
    }

    const outputObject: Record<string, unknown> = {};
    // An OAuth answer: only next to `state` is `code` a secret and not, say, a country code.
    const isOAuthAnswer = 'code' in obj && 'state' in obj;
    const keys = Object.keys(obj);
    for (const [index, key] of keys.entries()) {
      if (budget.left <= 0) {
        stats.removedExcessFields += keys.length - index;
        break;
      }
      budget.left -= 1;
      const nestedValue = (value as Record<string, unknown>)[key];
      if (isSensitiveField(key, nestedValue) || (isOAuthAnswer && (key === 'code' || key === 'state'))) {
        stats.redactedSensitiveFields += 1;
        outputObject[key] = REDACTED;
        continue;
      }
      const sanitizedNested = sanitizePayloadValue(nestedValue, stats, seen, depth + 1, budget);
      if (sanitizedNested !== undefined) {
        outputObject[key] = sanitizedNested;
      }
    }
    return outputObject;
  } finally {
    seen.delete(obj);
  }
};

export const sanitizeClientPayloadForLog = (payload: unknown, maxValues = Number.POSITIVE_INFINITY) => {
  const stats: PayloadSanitizeStats = {
    removedBinaryFields: 0,
    removedLargeTextFields: 0,
    removedCircularFields: 0,
    removedDeepFields: 0,
    redactedSensitiveFields: 0,
    removedExcessFields: 0,
  };
  const sanitized = sanitizePayloadValue(payload, stats, new WeakSet<object>(), 0, { left: maxValues });
  const hasOmissions = Object.values(stats).some((count) => count > 0);
  return {
    sanitized,
    stats: hasOmissions ? stats : null,
  };
};

export const sanitizeRequestPayloadForLog = (payload: unknown) => sanitizeClientPayloadForLog(payload, LOG_REQUEST_MAX_VALUES);

export const sanitizeMethodLogConfigs = (raw: unknown): Record<string, Partial<MethodLogConfig>> => {
  if (!raw || typeof raw !== 'object') return {};
  const input = raw as Record<string, unknown>;
  const output: Record<string, Partial<MethodLogConfig>> = {};

  Object.entries(input).forEach(([id, value]) => {
    if (!id || typeof value !== 'object' || value === null) return;
    const safeValue = value as Record<string, unknown>;
    output[id] = {
      enabled: typeof safeValue.enabled === 'boolean' ? safeValue.enabled : undefined,
      minLevel: parseLogLevel(safeValue.minLevel),
    };
  });

  return output;
};
