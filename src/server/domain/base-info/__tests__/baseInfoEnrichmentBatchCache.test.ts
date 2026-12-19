import { describe, expect, it } from 'vitest';
import {
  readCachedBaseInfoEnrichmentRow,
  resetBaseInfoEnrichmentBatchCacheForTests,
  writeCachedBaseInfoEnrichmentRow,
} from '../baseInfoEnrichmentBatchCache';

describe('base info enrichment cache', () => {
  it('keeps each id so a later page only misses the new ids', () => {
    resetBaseInfoEnrichmentBatchCacheForTests();
    writeCachedBaseInfoEnrichmentRow('ar', '1', { id: '1', title: 'One' });
    writeCachedBaseInfoEnrichmentRow('ar', '2', null);

    expect(readCachedBaseInfoEnrichmentRow('ar', '1')).toEqual({ id: '1', title: 'One' });
    expect(readCachedBaseInfoEnrichmentRow('ar', '2')).toBeNull();
    expect(readCachedBaseInfoEnrichmentRow('ar', '3')).toBeUndefined();
  });
});
