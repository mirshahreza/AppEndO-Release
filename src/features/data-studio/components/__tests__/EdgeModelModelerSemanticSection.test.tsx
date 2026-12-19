/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import type { EdgeModelDefinition } from '../../../../shared/api/contracts/data-api';

/** #31 Phase 4 (decision 16) — the modeler's "Meaning for the assistant" section. */

const mutateAsync = vi.fn(async ({ modelId }: { modelId: string }) => ({ id: modelId }));

vi.mock('../../../../core/culture/CultureContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../core/culture/CultureContext')>()),
  useCultureT: () => (key: string) => key,
}));

vi.mock('../../../../shared/api/queries/data-api', () => ({
  usePatchEdgeModelMutation: () => ({ mutateAsync, isPending: false }),
}));

vi.mock('../../../../shared/api/queries/dbEnrichment', () => ({
  useDbEnrichmentDocumentationQuery: () => ({ refetch: vi.fn(async () => ({ data: undefined })), isFetching: false }),
}));

import { EdgeModelModelerSemanticSection } from '../EdgeModelModelerSemanticSection';

const column = (name: string, isPrimaryKey = false) => ({
  name, field: name, dataType: 'int', sequelizeType: 'INTEGER', allowNull: !isPrimaryKey, isPrimaryKey, isForeignKey: false,
});

const model = (semantic?: EdgeModelDefinition['semantic']): EdgeModelDefinition => ({
  id: 'em_orders',
  dataSourceId: 'ds_1',
  schema: null,
  objectName: 'orders',
  objectType: 'TABLE',
  sequelize: { modelName: 'orders', tableName: 'orders' },
  columns: [column('id', true), column('status')],
  primaryKey: 'id',
  associations: [],
  schemaFingerprint: 'fp',
  readOnly: false,
  labels: { title: 'Orders' },
  status: 'ready',
  ...(semantic ? { semantic } : {}),
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
});

describe('EdgeModelModelerSemanticSection', () => {
  afterEach(() => {
    cleanup();
    mutateAsync.mockClear();
  });

  it('summarizes a described model', () => {
    render(
      <EdgeModelModelerSemanticSection
        model={model({ description: 'One customer order.', synonyms: { fa: ['سفارش'] }, columns: { status: { description: 'State.', personal: true } } })}
        peerModels={[]}
      />,
    );
    expect(screen.getByText('One customer order.')).toBeInTheDocument();
    expect(screen.getByText('سفارش')).toBeInTheDocument();
    expect(screen.getByText(/dataStudio\.semantic\.columnsSection: 1\/2/)).toBeInTheDocument();
  });

  it('edits the table meaning and saves the semantic layer', async () => {
    render(<EdgeModelModelerSemanticSection model={model()} peerModels={[]} />);
    expect(screen.getByText('dataStudio.semantic.empty')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'dataStudio.semantic.edit' }));
    fireEvent.change(screen.getByLabelText('dataStudio.semantic.description'), { target: { value: 'One customer order.' } });
    fireEvent.change(
      screen.getByLabelText('dataStudio.semantic.tableSection dataStudio.semantic.synonymsFa'),
      { target: { value: 'سفارش، خرید' } },
    );
    fireEvent.change(screen.getByLabelText('dataStudio.semantic.enumSamples'), { target: { value: '1 = first' } });
    fireEvent.click(screen.getByRole('button', { name: /dataStudio\.semantic\.save/ }));

    await waitFor(() => expect(mutateAsync).toHaveBeenCalledTimes(1));
    expect(mutateAsync).toHaveBeenCalledWith({
      modelId: 'em_orders',
      patch: {
        semantic: {
          description: 'One customer order.',
          synonyms: { fa: ['سفارش', 'خرید'] },
          columns: { id: { enumSamples: ['1 = first'] } },
        },
      },
    });
  });
});
