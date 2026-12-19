import { describe, expect, it } from 'vitest';
import { applyCrudSetFilterBar, type CrudSetSpec } from '../crudSetSpec';

describe('CrudSet filterBar.searchFields', () => {
  const base: Pick<CrudSetSpec, 'columns' | 'filterBar' | 'name' | 'listBody' | 'kanban'> = {
    name: 'Items',
    columns: [
      { field: 'title', label: 'Title' },
      { field: 'code', label: 'Code' },
    ],
    filterBar: {
      search: true,
      searchFields: ['title'],
      filters: [],
    },
    listBody: 'grid',
    kanban: undefined,
  };

  it('searches only configured fields', () => {
    const rows = [
      { title: 'Alpha', code: 'BETA-1' },
      { title: 'Gamma', code: 'G-2' },
    ];
    const filtered = applyCrudSetFilterBar(rows, base, {
      searchText: 'beta',
      checkboxSelections: {},
      radioSelections: {},
      matchLogicByFilterId: {},
    });
    expect(filtered).toHaveLength(0);
  });
});