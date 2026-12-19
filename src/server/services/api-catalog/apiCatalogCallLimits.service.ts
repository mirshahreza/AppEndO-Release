import { createHash } from 'node:crypto';
import {
  API_CATALOG_IDEMPOTENCY_KEY_PATTERN,
  API_CATALOG_IDEMPOTENCY_TTL_MS,
  type ApiCatalogQuotaDto,
  type ApiCatalogQuotaTarget,
} from '../../../shared/api/contracts/api-catalog/types';
import { apiCatalogCallLimitsRepository } from '../../domain/api-catalog/apiCatalogCallLimitsRepository';

/**
 * #582 — idempotency keys and call quotas for run_operation and the outbound proxy
 * (specs/api-catalog/phase-6/limits.md).
 *
 * Quotas: an admin rule says how many calls each matching user may make in a sliding window. A user
 * matches a rule by id, by role, or always (`everyone`). Every matching rule must pass. Calls are
 * counted from the call log (operations) or the connection activity (proxy); refusals and replays
 * do not count.
 *
 * Idempotency: a change sent with a key runs once per (user, scope, key) for 24 hours. A repeat with
 * the same arguments returns the stored result; different arguments are a conflict; a repeat while
 * the first is still running is refused. Only a success is stored, so a failed call can be retried
 * with the same key.
 */

export type QuotaSubject = { userId: number; roles: readonly string[] };

export type QuotaDecision =
  | { allowed: true }
  | { allowed: false; quotaId: string; maxCalls: number; windowSeconds: number };

export type StoredResult = { statusCode: number; payload: unknown };

export type IdempotencyBegin =
  | { kind: 'new'; token: string }
  | { kind: 'replay'; result: StoredResult }
  | { kind: 'conflict' }
  | { kind: 'in_progress' };

export type CallLimitsRepository = Pick<typeof apiCatalogCallLimitsRepository,
  | 'findIdempotencyKey'
  | 'claimIdempotencyKey'
  | 'completeIdempotencyKey'
  | 'deleteIdempotencyKey'
  | 'deleteExpiredIdempotencyKeys'
  | 'listQuotas'
  | 'countOperationCalls'
  | 'countProxyCalls'>;

export type CallLimits = {
  checkQuota: (target: ApiCatalogQuotaTarget, subject: QuotaSubject, id: string) => Promise<QuotaDecision>;
  beginIdempotent: (input: { userId: number; scope: string; key: string; args: unknown }) => Promise<IdempotencyBegin>;
  completeIdempotent: (token: string, result: StoredResult) => Promise<void>;
  releaseIdempotent: (token: string) => Promise<void>;
};

export const isValidIdempotencyKey = (value: unknown): value is string => (
  typeof value === 'string' && API_CATALOG_IDEMPOTENCY_KEY_PATTERN.test(value)
);

/** JSON with object keys sorted, so the same arguments always hash the same. */
const canonicalJson = (value: unknown): string => {
  if (value === null || typeof value !== 'object') return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== undefined)
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0));
  return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(',')}}`;
};

export const hashArguments = (args: unknown): string => createHash('sha256').update(canonicalJson(args)).digest('hex');

export const patternMatches = (pattern: string, id: string): boolean => {
  if (pattern === '*') return true;
  if (pattern.endsWith('.*')) return id.startsWith(pattern.slice(0, -1));
  return pattern === id;
};

export const quotaApplies = (quota: ApiCatalogQuotaDto, target: ApiCatalogQuotaTarget, subject: QuotaSubject, id: string): boolean => {
  if (!quota.enabled || quota.target !== target || !patternMatches(quota.pattern, id)) return false;
  if (quota.scopeKind === 'everyone') return true;
  if (quota.scopeKind === 'user') return quota.scopeValue === String(subject.userId);
  const role = quota.scopeValue.trim().toUpperCase();
  return subject.roles.some((item) => item.toUpperCase() === role);
};

const EXPIRED_SWEEP_INTERVAL_MS = 60 * 60 * 1000;
/** A pending key older than this belongs to a call that never finished (a restart, say): it is freed. */
export const IDEMPOTENCY_PENDING_STALE_MS = 15 * 60 * 1000;

export const createCallLimits = (
  repository: CallLimitsRepository = apiCatalogCallLimitsRepository,
  now: () => number = Date.now,
): CallLimits => {
  let lastSweep = 0;
  const sweepExpired = () => {
    if (now() - lastSweep < EXPIRED_SWEEP_INTERVAL_MS) return;
    lastSweep = now();
    void repository.deleteExpiredIdempotencyKeys(new Date(lastSweep)).catch(() => undefined);
  };
  return {
    async checkQuota(target, subject, id) {
      const quotas = (await repository.listQuotas()).filter((quota) => quotaApplies(quota, target, subject, id));
      for (const quota of quotas) {
        const since = new Date(now() - quota.windowSeconds * 1000);
        const used = target === 'operation'
          ? await repository.countOperationCalls(subject.userId, since, quota.pattern)
          : await repository.countProxyCalls(subject.userId, since, quota.pattern);
        if (used >= quota.maxCalls) {
          return { allowed: false, quotaId: quota.id, maxCalls: quota.maxCalls, windowSeconds: quota.windowSeconds };
        }
      }
      return { allowed: true };
    },

    async beginIdempotent({ userId, scope, key, args }) {
      sweepExpired();
      const argsHash = hashArguments(args);
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const existing = await repository.findIdempotencyKey(userId, scope, key);
        const stalePending = existing?.state !== 'done'
          && now() - new Date(existing?.createdAt ?? 0).getTime() > IDEMPOTENCY_PENDING_STALE_MS;
        if (existing && (new Date(existing.expiresAt).getTime() <= now() || stalePending)) {
          await repository.deleteIdempotencyKey(existing.id);
        } else if (existing) {
          if (existing.argsHash !== argsHash) return { kind: 'conflict' };
          if (existing.state !== 'done') return { kind: 'in_progress' };
          let payload: unknown = null;
          try {
            payload = existing.responseJson ? JSON.parse(existing.responseJson) : null;
          } catch {
            payload = null;
          }
          return { kind: 'replay', result: { statusCode: Number(existing.statusCode ?? 200), payload } };
        }
        const token = await repository.claimIdempotencyKey({ userId, scope, idemKey: key, argsHash, ttlMs: API_CATALOG_IDEMPOTENCY_TTL_MS });
        if (token) return { kind: 'new', token };
        // Another call claimed the key between the read and the insert: read it again.
      }
      return { kind: 'in_progress' };
    },

    async completeIdempotent(token, result) {
      await repository.completeIdempotencyKey(token, result.statusCode, JSON.stringify(result.payload ?? null));
    },

    async releaseIdempotent(token) {
      await repository.deleteIdempotencyKey(token);
    },
  };
};

let defaultLimits: CallLimits | null = null;

export const getCallLimits = (): CallLimits => {
  if (!defaultLimits) defaultLimits = createCallLimits();
  return defaultLimits;
};

export const describeQuotaRefusal = (decision: Extract<QuotaDecision, { allowed: false }>): string => {
  const window = decision.windowSeconds % 3600 === 0
    ? `${decision.windowSeconds / 3600} hour(s)`
    : decision.windowSeconds % 60 === 0
      ? `${decision.windowSeconds / 60} minute(s)`
      : `${decision.windowSeconds} second(s)`;
  return `Call quota reached: at most ${decision.maxCalls} call(s) per ${window}. Try again later.`;
};
