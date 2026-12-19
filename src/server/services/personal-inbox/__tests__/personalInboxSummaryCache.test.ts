import { afterEach, describe, expect, it, vi } from 'vitest';

import type { PersonalInboxSummary } from '../../../../shared/api/contracts/personal-inbox/types';
import {
  PERSONAL_INBOX_SUMMARY_CACHE_TTL_MS,
  coalescePersonalInboxSummaryCompute,
  invalidatePersonalInboxSummaryCache,
  readPersonalInboxSummaryCache,
  resetPersonalInboxSummaryCacheForTests,
} from '../personalInboxSummaryCache';

const summary = (attentionCount: number): PersonalInboxSummary => ({
  attentionCount,
  breakdown: { workItems: attentionCount, feedback: 0, alerts: 0 },
  preview: [],
});

afterEach(() => {
  resetPersonalInboxSummaryCacheForTests();
  vi.restoreAllMocks();
});

describe('personal inbox summary cache', () => {
  it('keeps a per-user summary for the short ttl', async () => {
    expect(PERSONAL_INBOX_SUMMARY_CACHE_TTL_MS).toBeGreaterThanOrEqual(120_000);
    const run = vi.fn(async () => summary(2));
    const first = await coalescePersonalInboxSummaryCompute(7, run);
    const second = await coalescePersonalInboxSummaryCompute(7, run);
    expect(second).toBe(first);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('drops the cached summary when an inbox event invalidates it', async () => {
    const run = vi.fn(async () => summary(run.mock.calls.length));
    await coalescePersonalInboxSummaryCompute(7, run);
    invalidatePersonalInboxSummaryCache(7);
    expect(readPersonalInboxSummaryCache(7)).toBeNull();
    const next = await coalescePersonalInboxSummaryCompute(7, run);
    expect(next.attentionCount).toBe(2);
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('does not store a summary that finished after invalidation', async () => {
    let release: (value: PersonalInboxSummary) => void = () => undefined;
    const pending = coalescePersonalInboxSummaryCompute(4, () => new Promise((resolve) => {
      release = resolve;
    }));
    invalidatePersonalInboxSummaryCache(4);
    release(summary(9));
    await pending;
    expect(readPersonalInboxSummaryCache(4)).toBeNull();
  });
});
