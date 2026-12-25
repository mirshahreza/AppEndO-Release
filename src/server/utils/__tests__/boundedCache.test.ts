import { describe, expect, it } from 'vitest';
import { BoundedCache } from '../boundedCache';

describe('BoundedCache (#326)', () => {
  it('drops the entry used longest ago when it is full, and keeps null values', () => {
    const cache = new BoundedCache<string | null>(2);
    cache.set('a', 'A');
    cache.set('b', null);
    expect(cache.get('a')).toBe('A');
    cache.set('c', 'C');
    expect([cache.has('a'), cache.has('b'), cache.has('c'), cache.size]).toEqual([true, false, true, 2]);
    cache.set('d', null);
    expect([cache.has('d'), cache.get('d')]).toEqual([true, null]);
  });
});
