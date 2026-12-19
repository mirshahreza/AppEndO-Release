import { describe, expect, it } from 'vitest';
import {
  buildDataSourcesListRelativePath,
  isUnknownDataSourcesNestedPath,
} from '../dataSourcesRoute';

describe('dataSourcesRoute', () => {
  it('flags any nested data-source path as unknown', () => {
    expect(isUnknownDataSourcesNestedPath('data-sources')).toBe(false);
    expect(isUnknownDataSourcesNestedPath(undefined)).toBe(false);
    expect(isUnknownDataSourcesNestedPath('data-sources/questions/ds-1')).toBe(true);
    expect(isUnknownDataSourcesNestedPath('data-sources/edit/ds-1')).toBe(true);
  });

  it('builds culture-aware list paths', () => {
    expect(buildDataSourcesListRelativePath('studio')).toBe('data-sources');
    expect(buildDataSourcesListRelativePath('us')).toBe('studio/data-sources');
  });
});
