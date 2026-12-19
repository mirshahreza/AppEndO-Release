import { describe, expect, it } from 'vitest';
import { computeWindowedHitCount, isComponentUsageActiveInWindow } from '../componentUsageWindowHits';

const NOW = Date.parse('2026-06-01T12:00:00.000Z');

describe('componentUsageWindowHits', () => {
  it('returns 0 when last hit is outside the window', () => {
    const lastHitAt = '2026-01-01T00:00:00.000Z';
    expect(computeWindowedHitCount(50, lastHitAt, 90, NOW)).toBe(0);
    expect(isComponentUsageActiveInWindow(lastHitAt, 90, NOW)).toBe(false);
  });

  it('returns lifetime count when last hit is inside the window', () => {
    const lastHitAt = '2026-05-20T00:00:00.000Z';
    expect(computeWindowedHitCount(50, lastHitAt, 90, NOW)).toBe(50);
    expect(isComponentUsageActiveInWindow(lastHitAt, 90, NOW)).toBe(true);
  });
});