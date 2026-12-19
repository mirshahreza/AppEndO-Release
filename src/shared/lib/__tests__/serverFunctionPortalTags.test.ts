import { describe, expect, it } from 'vitest';
import {
  buildPortalFunctionTag,
  parsePortalSegmentFromFunctionTag,
  readPortalSegmentFromMetadata,
  upsertPortalTagInMetadata,
} from '../serverFunctionPortalTags';

describe('serverFunctionPortalTags', () => {
  it('builds and parses portal:{segment} tags', () => {
    expect(buildPortalFunctionTag('Ops')).toBe('portal:ops');
    expect(buildPortalFunctionTag('  Shop  ')).toBe('portal:shop');
    expect(buildPortalFunctionTag('')).toBe('');
    expect(parsePortalSegmentFromFunctionTag('portal:ops')).toBe('ops');
    expect(parsePortalSegmentFromFunctionTag('openapi')).toBeNull();
  });

  it('reads the portal segment from apiDoc tags', () => {
    expect(readPortalSegmentFromMetadata({
      apiDoc: { tags: ['shop', 'portal:ops', 'internal'] },
    })).toBe('ops');
    expect(readPortalSegmentFromMetadata(null)).toBe('');
  });

  it('upserts a single portal tag without dropping unrelated tags', () => {
    const next = upsertPortalTagInMetadata(
      { apiDoc: { tags: ['shop', 'portal:legacy'], summary: 'Settings' } },
      'Ops',
    );

    expect(next.apiDoc?.tags).toEqual(['shop', 'portal:ops']);
    expect(next.apiDoc?.summary).toBe('Settings');
  });

  it('removes the portal tag when the segment is cleared', () => {
    const next = upsertPortalTagInMetadata(
      { apiDoc: { tags: ['portal:ops', 'shop'] } },
      '   ',
    );

    expect(next.apiDoc?.tags).toEqual(['shop']);
  });
});
