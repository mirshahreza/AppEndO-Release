import { describe, expect, it } from 'vitest';
import {
  parsePerformanceSettingsInput,
  performanceFieldWarning,
  recommendEdgePoolMax,
  recommendMssqlPoolMax,
  recommendSqlMaxMemoryMb,
} from '../performanceSettings';
import { isPoolAcquireTimeoutError } from '../poolAcquireTimeout';

describe('performance recommendations', () => {
  it('leaves at least 3 GB and about 55 percent for SQL memory', () => {
    expect(recommendSqlMaxMemoryMb(16 * 1024)?.value).toBe(Math.round(16 * 1024 * 0.55));
    expect(recommendSqlMaxMemoryMb(6 * 1024)?.value).toBe((6 * 1024) - 3072);
    expect(recommendSqlMaxMemoryMb(512)).toBeNull();
  });

  it('sizes pools from CPU and worker threads', () => {
    expect(recommendEdgePoolMax(8, 576).value).toBe(32);
    expect(recommendMssqlPoolMax(8, 576).value).toBe(16);
  });

  it('warns when a number is far from the recommendation without blocking save', () => {
    expect(performanceFieldWarning(10, 32)).toBe('far');
    expect(performanceFieldWarning(30, 32)).toBeNull();
    const parsed = parsePerformanceSettingsInput({
      sqlServerMaxMemoryMb: 10,
      edgePoolMax: '',
      memberDirectoryCountCacheTtlMs: 30000,
      dashboardWidgetCacheTtlMs: 60000,
    });
    expect('settings' in parsed).toBe(true);
  });

  it('rejects non-integers', () => {
    const parsed = parsePerformanceSettingsInput({ edgePoolMax: 'nope' });
    expect(parsed).toEqual({ error: 'Data API pool max must be a positive whole number, or empty.' });
  });
});

describe('isPoolAcquireTimeoutError', () => {
  it('matches Sequelize acquire timeouts', () => {
    expect(isPoolAcquireTimeoutError(Object.assign(new Error('Operation timeout'), { name: 'TimeoutError' }))).toBe(true);
    expect(isPoolAcquireTimeoutError(new Error('Invalid column name'))).toBe(false);
  });
});
