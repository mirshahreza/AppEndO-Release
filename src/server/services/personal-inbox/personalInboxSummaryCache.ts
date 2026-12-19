import type { PersonalInboxSummary } from '../../../shared/api/contracts/personal-inbox/types';

/** Longer than the 2-minute bell poll so the scheduled refresh still hits this cache. */
export const PERSONAL_INBOX_SUMMARY_CACHE_TTL_MS = 180_000;

type CacheEntry = {
  expiresAt: number;
  value: PersonalInboxSummary;
};

const summaryCache = new Map<number, CacheEntry>();
const inflightByUserId = new Map<number, Promise<PersonalInboxSummary>>();
const summaryEpoch = new Map<number, number>();

export const resetPersonalInboxSummaryCacheForTests = (): void => {
  summaryCache.clear();
  inflightByUserId.clear();
  summaryEpoch.clear();
};

export function invalidatePersonalInboxSummaryCache(userId: number): void {
  summaryCache.delete(userId);
  summaryEpoch.set(userId, (summaryEpoch.get(userId) ?? 0) + 1);
}

export function readPersonalInboxSummaryCache(userId: number): PersonalInboxSummary | null {
  const entry = summaryCache.get(userId);
  if (!entry) {
    return null;
  }
  if (entry.expiresAt <= Date.now()) {
    summaryCache.delete(userId);
    return null;
  }
  return entry.value;
}

function writePersonalInboxSummaryCache(userId: number, summary: PersonalInboxSummary): void {
  summaryCache.set(userId, {
    value: summary,
    expiresAt: Date.now() + PERSONAL_INBOX_SUMMARY_CACHE_TTL_MS,
  });
}

export function coalescePersonalInboxSummaryCompute(
  userId: number,
  run: () => Promise<PersonalInboxSummary>,
): Promise<PersonalInboxSummary> {
  const cached = readPersonalInboxSummaryCache(userId);
  if (cached) {
    return Promise.resolve(cached);
  }
  const existing = inflightByUserId.get(userId);
  if (existing) {
    return existing;
  }
  const epoch = summaryEpoch.get(userId) ?? 0;
  const promise = run().then((summary) => {
    if ((summaryEpoch.get(userId) ?? 0) === epoch) {
      writePersonalInboxSummaryCache(userId, summary);
    }
    return summary;
  }).finally(() => {
    if (inflightByUserId.get(userId) === promise) {
      inflightByUserId.delete(userId);
    }
  });
  inflightByUserId.set(userId, promise);
  return promise;
}