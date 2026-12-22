// @vitest-environment jsdom
import React from 'react';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EdgeModelRelationsPanelEntry } from '../../hooks/useEdgeModelRelationsManager';
import { EdgeModelRelationsPanel } from '../EdgeModelRelationsPanel';

const api = vi.hoisted(() => {
  const association = { id: 'a1', kind: 'belongsTo', targetModelId: 'm2', foreignKey: 'category_id', as: 'category', source: 'manual' };
  const relation = { fromTable: 'products', fromColumn: 'category_id', toTable: 'categories', toColumn: 'id', constraintName: 'fk_category' };
  const model = { id: 'm1', objectName: 'products', dataSourceId: 'ds', labels: {}, columns: [], associations: [association] };
  const query = (data: unknown) => ({ data, isLoading: false, isError: false, isFetching: false, error: null, refetch: vi.fn() });
  return {
    patch: vi.fn(),
    drop: vi.fn(),
    model: query(model),
    models: query([model, { ...model, id: 'm2', objectName: 'categories', associations: [] }]),
    sources: query({ items: [{ id: 'ds', type: 'mssql' }] }),
    relations: query({ focusObject: 'products', tables: [], relations: [relation] }),
  };
});

vi.mock('../../../../shared/lib/useViewportTier', () => ({ useViewportTier: () => 'desktop' }));
vi.mock('../../../../core/culture/CultureContext', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useOptionalCultureT: () => (key: string) => key,
  useCultureT: () => (key: string) => key,
}));
vi.mock('../../../../shared/api/queries/data-api', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useEdgeModelQuery: () => api.model,
  useEdgeModelsQuery: () => api.models,
  usePatchEdgeModelMutation: () => ({ mutateAsync: api.patch }),
}));
vi.mock('../../../../shared/api/queries/data-sources', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useDataSourcesQuery: () => api.sources,
  useDataSourceObjectRelationsQuery: () => api.relations,
  useDropForeignKeyConstraintMutation: () => ({ mutateAsync: api.drop }),
}));
vi.mock('../../hooks/useSchemaRelationsDiagramLayoutPersistence', () => ({
  useSchemaRelationsDiagramLayoutPersistence: () => ({ savedLayout: null, persistLayout: vi.fn(), isLayoutHydrating: false }),
}));
vi.mock('../EdgeSchemaRelationsDiagram', () => ({ EdgeSchemaRelationsDiagram: () => null }));

afterEach(cleanup);

describe('deleting a relation together with its foreign key', () => {
  it('after a half failure asks only about the foreign key and retries only that part', async () => {
    api.patch.mockResolvedValue({});
    api.drop.mockRejectedValueOnce(new Error('Request failed (500)')).mockResolvedValueOnce({});
    render(
      <EdgeModelRelationsPanel
        panel={{
          id: 'p',
          cascadeIndex: 0,
          zOrder: 1,
          context: { dataSourceId: 'ds', dataSourceName: 'Main', row: { name: 'products', objectKind: 'TABLE', edgeModelId: 'm1' } },
        } as unknown as EdgeModelRelationsPanelEntry}
        onClose={vi.fn()}
        onFocus={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'dataStudio.relation.panel.list' }));
    fireEvent.click(screen.getByRole('button', { name: 'dataStudio.relation.list.delete' }));
    expect(screen.getByText('confirmDelete.relation.bothWarning')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'confirmDelete.relation.title' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/^dataStudio\.relation\.error\.foreignKeyKept$/);
    expect(screen.queryByText('confirmDelete.relation.bothWarning')).toBeNull();
    expect(screen.getByText('confirmDelete.relation.physicalWarning')).toBeInTheDocument();
    expect(screen.queryByText('dataStudio.relation.notice.logicalDeleted')).toBeNull();

    fireEvent.click(await screen.findByRole('button', { name: 'confirmDelete.relation.physicalTitle' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(api.patch).toHaveBeenCalledTimes(1);
    expect(api.drop).toHaveBeenCalledTimes(2);
  });
});
