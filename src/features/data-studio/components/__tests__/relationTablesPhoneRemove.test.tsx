// @vitest-environment jsdom
import React from 'react';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EdgeModelDefinition } from '../../../../shared/api/contracts/data-api';
import { EdgeModelBelongsToAttachedFieldsEditor } from '../EdgeModelBelongsToAttachedFieldsEditor';
import { EdgeModelRelationTargetFilterEditor } from '../EdgeModelRelationTargetFilterEditor';

vi.mock('../../../../shared/lib/useViewportTier', () => ({ useViewportTier: () => 'phone' }));

const columns = [{ name: 'id', dataType: 'int' }, { name: 'full_name', dataType: 'nvarchar' }];

describe('relation tables as cards on a phone', () => {
  afterEach(cleanup);

  it('removes an allowed-records condition', () => {
    const onChange = vi.fn();
    render(
      <EdgeModelRelationTargetFilterEditor
        targetColumns={columns}
        value={[{ column: 'id', op: 'eq', value: '1' }, { column: 'full_name', op: 'eq', value: 'x' }]}
        onChange={onChange}
      />,
    );
    expect(document.querySelector('[data-table-grid-border-width="0"]')).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Remove condition 1' }));
    expect(onChange).toHaveBeenCalledWith([{ column: 'full_name', op: 'eq', value: 'x' }]);
  });

  it('removes an attached field', () => {
    const onChange = vi.fn();
    render(
      <EdgeModelBelongsToAttachedFieldsEditor
        foreignKey="customer_id"
        associationAs="customer"
        targetModel={{ id: 'm1', objectName: 'customers', labels: {}, schemaName: 'dbo', primaryKey: 'id', columns } as unknown as EdgeModelDefinition}
        value={[{ sourceColumn: 'full_name', as: 'customer_full_name' }]}
        onChange={onChange}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Remove full_name' }));
    expect(onChange).toHaveBeenCalledWith([]);
  });
});
