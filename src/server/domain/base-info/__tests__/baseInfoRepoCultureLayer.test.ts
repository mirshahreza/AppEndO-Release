import { describe, expect, it } from 'vitest';
import { layerRepoBaseInfoTitles } from '../baseInfoRepoCultureLayer';
describe('repo Base Info titles layer', () => {
  it('fills missing and English-echo titles, keeps admin edits', () => {
    const merged = layerRepoBaseInfoTitles(
      { 'base_info.title.1': 'Article', 'base_info.title.2': 'Custom', other: 'x' },
      { 'base_info.title.1': 'مقالة', 'base_info.title.2': 'خبر', 'base_info.title.3': 'إعلان', other: 'y' },
      { 'base_info.title.1': 'Article', 'base_info.title.2': 'News', 'base_info.title.3': 'Announcement' },
    );
    expect(merged['base_info.title.1']).toBe('مقالة');
    expect(merged['base_info.title.2']).toBe('Custom');
    expect(merged['base_info.title.3']).toBe('إعلان');
    expect(merged.other).toBe('x');
  });

});
