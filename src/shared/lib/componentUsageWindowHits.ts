const MS_PER_DAY = 86_400_000;

/**
 * Summary-table v1: we only store lifetime hit_count + last_hit_at (no per-day rollup).
 * When last_hit_at falls inside the window, return the lifetime count; otherwise 0.
 */
export const computeWindowedHitCount = (
  hitCount: number,
  lastHitAt: Date | string | null | undefined,
  windowDays: number,
  nowMs: number = Date.now(),
): number => {
  if (!lastHitAt || hitCount <= 0 || windowDays <= 0) {
    return 0;
  }
  const last = lastHitAt instanceof Date ? lastHitAt : new Date(lastHitAt);
  if (Number.isNaN(last.getTime())) {
    return 0;
  }
  const cutoff = nowMs - windowDays * MS_PER_DAY;
  if (last.getTime() < cutoff) {
    return 0;
  }
  return hitCount;
};

export const isComponentUsageActiveInWindow = (
  lastHitAt: Date | string | null | undefined,
  windowDays: number,
  nowMs: number = Date.now(),
): boolean => computeWindowedHitCount(1, lastHitAt, windowDays, nowMs) > 0;