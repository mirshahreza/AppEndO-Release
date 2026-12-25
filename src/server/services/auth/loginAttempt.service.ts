import { logger } from '../../../core/logging/Logger';
import { hasRecentSessionFromIp } from '../../domain/auth/authRefreshTokenRepository';
import {
  accountBucket,
  accountIpBucket,
  ipBucket,
  otpSendBucket,
  type AuthThrottleBucket,
  type AuthThrottleSubject,
} from '../../domain/auth/authThrottleKeys';
import {
  blockAuthThrottle,
  clearAuthThrottles,
  deleteExpiredAuthThrottles,
  hitAuthThrottle,
  readAuthThrottles,
  type AuthThrottleState,
} from '../../domain/auth/authThrottleRepository';
import { readAuthLockoutSettings } from '../settings/appSettings.service';

/**
 * #327 L1 — failed sign-ins, counted in the database so every node sees them.
 *
 * - Account: after the configured number of failures each further one makes the account wait, 30 seconds
 *   doubling up to 15 minutes. The wait always ends by itself; only an administrator sets `locked`.
 * - Network (IP): a much higher limit, because one office or operator shares an address.
 * - A network the user signed in from lately has its own small count for that account, so a stranger's
 *   failures cannot keep the user out.
 */
export type LoginAttempt = { subject: AuthThrottleSubject; ip: string };

export type LoginThrottleDecision = { blocked: boolean; retryAfterSeconds: number };

const FIRST_DELAY_MS = 30_000;
const MAX_DELAY_MS = 15 * 60_000;
/** After an account had to wait once, its count is remembered this long, or until a good sign-in. */
const ESCALATED_MEMORY_MS = 24 * 60 * 60_000;
const IP_LIMIT = 100;
const IP_WINDOW_MS = 15 * 60_000;
const TRUSTED_NETWORK_MS = 30 * 24 * 60 * 60_000;
const OTP_SEND_LIMIT = 5;
const OTP_SEND_WINDOW_MS = 15 * 60_000;
/** The most failures any setting allows before the waits start. */
const MAX_FAILURES_CEILING = 20;

const MEMORY_BUCKET_LIMIT = 10_000;
const DATABASE_RETRY_MS = 30_000;
const SWEEP_INTERVAL_MS = 10 * 60_000;

const NOT_BLOCKED: LoginThrottleDecision = { blocked: false, retryAfterSeconds: 0 };

const idOf = (bucket: AuthThrottleBucket): string => `${bucket.kind}:${bucket.key}`;

type AccountPolicy = { maxFailures: number; windowMs: number; maxDelayMs: number };

/** Turning the setting off keeps the ceiling and one-minute waits: guessing is never unlimited. */
const accountPolicy = (): AccountPolicy => {
  const { enabled, maxFailures, windowMs, lockMs } = readAuthLockoutSettings();
  if (!enabled) return { maxFailures: MAX_FAILURES_CEILING, windowMs: MAX_DELAY_MS, maxDelayMs: 60_000 };
  return {
    maxFailures: Math.max(1, Math.min(MAX_FAILURES_CEILING, Math.floor(maxFailures))),
    windowMs,
    maxDelayMs: Math.max(FIRST_DELAY_MS, Math.min(MAX_DELAY_MS, lockMs)),
  };
};

/* ---- Counters: the database, or a bounded map while the database does not answer ---- */

const memory = new Map<string, AuthThrottleState>();
let databaseRetryAt = 0;
let lastSweepAt = 0;

const readMemory = (bucket: AuthThrottleBucket, now: Date): AuthThrottleState | undefined => {
  const state = memory.get(idOf(bucket));
  if (state && state.expiresAt <= now) {
    memory.delete(idOf(bucket));
    return undefined;
  }
  return state;
};

const writeMemory = (bucket: AuthThrottleBucket, state: AuthThrottleState): void => {
  const id = idOf(bucket);
  memory.delete(id);
  if (memory.size >= MEMORY_BUCKET_LIMIT) {
    const oldest = memory.keys().next().value;
    if (oldest !== undefined) memory.delete(oldest);
  }
  memory.set(id, state);
};

/** Runs `query`, or `fallback` when the table cannot be used (an upgrade in progress, a database error). */
const withCounters = async <T>(query: () => Promise<T>, fallback: () => T): Promise<T> => {
  if (Date.now() < databaseRetryAt) return fallback();
  try {
    return await query();
  } catch (error) {
    databaseRetryAt = Date.now() + DATABASE_RETRY_MS;
    logger.warn('AuthThrottle', 'Sign-in counters are kept in memory: the database table did not answer.', {
      reason: error instanceof Error ? error.name : 'unknown',
    });
    return fallback();
  }
};

const read = (buckets: AuthThrottleBucket[], now: Date): Promise<Map<string, AuthThrottleState>> => withCounters(
  () => readAuthThrottles(buckets, now),
  () => new Map(buckets.flatMap((bucket) => {
    const state = readMemory(bucket, now);
    return state ? [[idOf(bucket), state] as const] : [];
  })),
);

const hit = (bucket: AuthThrottleBucket, now: Date, windowMs: number): Promise<AuthThrottleState> => {
  const expiresAt = new Date(now.getTime() + windowMs);
  return withCounters(() => hitAuthThrottle(bucket, { now, expiresAt }), () => {
    const current = readMemory(bucket, now);
    const next = current
      ? { ...current, failCount: current.failCount + 1 }
      : { failCount: 1, windowStartedAt: now, blockedUntil: null, expiresAt };
    writeMemory(bucket, next);
    return next;
  });
};

const block = (bucket: AuthThrottleBucket, now: Date, blockedUntil: Date, expiresAt: Date): Promise<void> => withCounters(
  () => blockAuthThrottle(bucket, blockedUntil, expiresAt),
  () => {
    const current = readMemory(bucket, now);
    if (current && (!current.blockedUntil || current.blockedUntil < blockedUntil)) {
      writeMemory(bucket, { ...current, blockedUntil, expiresAt });
    }
  },
);

const sweepExpired = (now: number): void => {
  if (now - lastSweepAt < SWEEP_INTERVAL_MS) return;
  lastSweepAt = now;
  void withCounters(() => deleteExpiredAuthThrottles(new Date(now)), () => undefined);
};

/* ---- Decisions ---- */

const waitOf = (state: AuthThrottleState | undefined, now: Date): LoginThrottleDecision => {
  const blockedUntil = state?.blockedUntil;
  if (!blockedUntil || blockedUntil <= now) return NOT_BLOCKED;
  return { blocked: true, retryAfterSeconds: Math.max(1, Math.ceil((blockedUntil.getTime() - now.getTime()) / 1000)) };
};

const signedInFromHere = async (attempt: LoginAttempt, now: Date): Promise<boolean> => {
  // Unknown identifiers ask too, so the answer takes the same time.
  const userId = 'userId' in attempt.subject ? attempt.subject.userId : 0;
  try {
    return await hasRecentSessionFromIp(userId, attempt.ip, new Date(now.getTime() - TRUSTED_NETWORK_MS));
  } catch {
    return false;
  }
};

/** Passwords being compared right now in this process, per counter. */
const running = new Map<string, number>();

const TOO_MANY_AT_ONCE: LoginThrottleDecision = { blocked: true, retryAfterSeconds: 1 };

/**
 * Asks whether this attempt may be checked, and runs `check` when it may. Attempts already running count
 * as failures until they end, so a burst of parallel guesses gets no more tries than a slow one.
 */
export const runLoginAttempt = async <T>(
  attempt: LoginAttempt,
  check: () => Promise<T>,
): Promise<{ throttle: LoginThrottleDecision } | { result: T }> => {
  const now = new Date();
  const account = accountBucket(attempt.subject);
  const accountIp = accountIpBucket(attempt.subject, attempt.ip);
  const ip = ipBucket(attempt.ip);
  const states = await read([account, accountIp, ip], now);

  const ipWait = waitOf(states.get(idOf(ip)), now);
  if (ipWait.blocked) return { throttle: ipWait };

  let bucket = account;
  const accountWait = waitOf(states.get(idOf(account)), now);
  if (accountWait.blocked) {
    if (!(await signedInFromHere(attempt, now))) return { throttle: accountWait };
    const ownWait = waitOf(states.get(idOf(accountIp)), now);
    if (ownWait.blocked) return { throttle: ownWait };
    bucket = accountIp;
  }

  const id = idOf(bucket);
  const free = Math.max(1, accountPolicy().maxFailures - (states.get(id)?.failCount ?? 0));
  const active = running.get(id) ?? 0;
  if (active >= free) return { throttle: TOO_MANY_AT_ONCE };
  running.set(id, active + 1);
  try {
    return { result: await check() };
  } finally {
    const left = (running.get(id) ?? 1) - 1;
    if (left > 0) running.set(id, left);
    else running.delete(id);
  }
};

const countAccountFailure = async (bucket: AuthThrottleBucket, now: Date, policy: AccountPolicy): Promise<void> => {
  const state = await hit(bucket, now, policy.windowMs);
  const over = state.failCount - policy.maxFailures;
  if (over < 0) return;
  const delayMs = Math.min(policy.maxDelayMs, FIRST_DELAY_MS * 2 ** Math.min(over, 10));
  await block(bucket, now, new Date(now.getTime() + delayMs), new Date(now.getTime() + ESCALATED_MEMORY_MS));
};

export const registerLoginFailure = async (attempt: LoginAttempt): Promise<void> => {
  const now = new Date();
  const policy = accountPolicy();
  const countIpFailure = async (): Promise<void> => {
    const bucket = ipBucket(attempt.ip);
    const state = await hit(bucket, now, IP_WINDOW_MS);
    if (state.failCount >= IP_LIMIT) await block(bucket, now, state.expiresAt, state.expiresAt);
  };
  await Promise.all([
    countAccountFailure(accountBucket(attempt.subject), now, policy),
    countAccountFailure(accountIpBucket(attempt.subject, attempt.ip), now, policy),
    countIpFailure(),
  ]);
  sweepExpired(now.getTime());
};

/** A good sign-in forgets the failures of the account. The count of the network stays. */
export const clearLoginFailures = async (attempt: LoginAttempt): Promise<void> => {
  const buckets = [accountBucket(attempt.subject), accountIpBucket(attempt.subject, attempt.ip)];
  for (const bucket of buckets) memory.delete(idOf(bucket));
  await withCounters(() => clearAuthThrottles(buckets), () => undefined);
};

/** Counts one code or link sent to the user. Blocked once the user got the most of this window. */
export const reserveOtpSend = async (userId: number): Promise<LoginThrottleDecision> => {
  const now = new Date();
  const state = await hit(otpSendBucket(userId), now, OTP_SEND_WINDOW_MS);
  if (state.failCount <= OTP_SEND_LIMIT) return NOT_BLOCKED;
  return {
    blocked: true,
    retryAfterSeconds: Math.max(1, Math.ceil((state.expiresAt.getTime() - now.getTime()) / 1000)),
  };
};

/** Test-only helper to reset the in-process state between cases. */
export const resetLoginAttemptsForTests = (): void => {
  memory.clear();
  running.clear();
  databaseRetryAt = 0;
  lastSweepAt = 0;
};
