import { afterEach, describe, expect, it, vi } from 'vitest';
import { cacheManager } from '../CacheManager';
import { logger } from '../../logging/Logger';

describe('CacheManager logging (#326)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('never hands a cached value to the logger', async () => {
    const seen: unknown[] = [];
    for (const level of ['debug', 'info', 'warn', 'error'] as const) {
      vi.spyOn(logger, level).mockImplementation((...args: unknown[]) => { seen.push(args); });
    }
    await cacheManager.set('test:326', { token: 'cached-value-marker' }, 30);
    await cacheManager.get('test:326');
    expect(JSON.stringify(seen)).not.toContain('cached-value-marker');
  });
});
