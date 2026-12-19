import { describe, expect, it } from 'vitest';
import { OPS_EDGE_MODEL_DATA_SOURCE_ID, PRODUCT_EDGE_MODEL_DATA_SOURCE_ID } from '../../../core/runtime/runtimePaths';
import { findModelDataSource } from '../findModelDataSource';

const sources = [
  { id: 'ds_other', isDefault: false },
  { id: 'ds_local_only', isDefault: true },
];

describe('findModelDataSource', () => {
  it('finds a data source by its own id', () => {
    expect(findModelDataSource(sources, 'ds_other')?.id).toBe('ds_other');
  });

  it('resolves the committed ops id to this instance default data source', () => {
    expect(findModelDataSource(sources, OPS_EDGE_MODEL_DATA_SOURCE_ID)?.id).toBe('ds_local_only');
  });

  it('keeps the ops id apart from the product id', () => {
    expect(OPS_EDGE_MODEL_DATA_SOURCE_ID).not.toBe(PRODUCT_EDGE_MODEL_DATA_SOURCE_ID);
    expect(findModelDataSource(sources, PRODUCT_EDGE_MODEL_DATA_SOURCE_ID)).toBeUndefined();
  });

  it('does not guess for an unknown id', () => {
    expect(findModelDataSource(sources, 'ds_missing')).toBeUndefined();
  });
});