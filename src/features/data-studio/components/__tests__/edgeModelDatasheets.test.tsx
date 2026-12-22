// @vitest-environment jsdom
import React from 'react';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { EdgeModelAssociation, EdgeModelColumn } from '../../../../shared/api/contracts/data-api';
import type { EdgeModelDatasheetPanelEntry } from '../../hooks/useEdgeModelDatasheetManager';
import { EdgeModelDatasheetPanel } from '../EdgeModelDatasheetPanel';
import { EdgeModelDesignerDatasheet } from '../EdgeModelDesignerDatasheet';
import { EdgeModelRelationsDatasheet } from '../EdgeModelRelationsDatasheet';

const state = vi.hoisted(() => ({ tier: 'phone', sheet: {} as Record<string, unknown> }));

vi.mock('../../../../shared/lib/useViewportTier', () => ({ useViewportTier: () => state.tier }));
vi.mock('../../../../core/culture/CultureContext', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useOptionalCultureT: () => (key: string) => key,
  useCultureT: () => (key: string) => key,
}));
vi.mock('../../../../shared/ui/MonacoEditorPanel', () => ({
  MonacoEditorPanel: () => null,
  setupSqlScriptEditorOnMount: () => undefined,
  SQL_SCRIPT_MONACO_OPTIONS: {},
}));
vi.mock('../../hooks/useEdgeModelDatasheetInstance', () => ({
  useEdgeModelDatasheetInstance: () => state.sheet,
}));

afterEach(cleanup);

const association = {
  id: 'a1', kind: 'belongsTo', targetModelId: 'm1', foreignKey: 'category_id', as: 'category', source: 'manual',
} as EdgeModelAssociation;
const relation = {
  fromTable: 'products', fromColumn: 'category_id', toTable: 'categories', toColumn: 'id', constraintName: 'fk_category',
};

describe('EdgeModelRelationsDatasheet', () => {
  const renderList = (onDeleteBoth = vi.fn()) => {
    render(
      <EdgeModelRelationsDatasheet
        dataSourceId="ds"
        dataSourceName="Main"
        dataSourceType="mssql"
        objectName="products"
        objectType="TABLE"
        physicalRelations={[relation]}
        associations={[association]}
        peerModels={[{ id: 'm1', objectName: 'categories', labels: { title: 'categories' } }]}
        canEditLogical
        isAssociationLocked={() => false}
        onEditLogical={vi.fn()}
        onDeleteLogical={vi.fn()}
        onDeleteBoth={onDeleteBoth}
      />,
    );
    return onDeleteBoth;
  };

  it('stacks both ends and keeps the actions reachable on a phone', () => {
    state.tier = 'phone';
    const onDeleteBoth = renderList();
    expect(screen.queryByRole('columnheader')).toBeNull();
    expect(screen.getByText('products.category_id')).toBeInTheDocument();
    expect(screen.getByText('categories.id')).toBeInTheDocument();
    expect(screen.getByText('dataStudio.relation.kind.belongsTo')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /actions\.delete/ }));
    expect(onDeleteBoth).toHaveBeenCalledWith(association, relation);
  });

  it('stays a table on a desktop', () => {
    state.tier = 'desktop';
    const onDeleteBoth = renderList();
    expect(screen.getAllByRole('columnheader')).toHaveLength(7);
    fireEvent.click(screen.getByRole('button', { name: 'dataStudio.relation.list.delete' }));
    expect(onDeleteBoth).toHaveBeenCalledTimes(1);
  });
});

describe('EdgeModelDesignerDatasheet', () => {
  it('labels cells, shows an unknown type by its name and locks only the primary key', () => {
    state.tier = 'desktop';
    const column = (name: string, patch: Partial<EdgeModelColumn>) => ({
      name, field: name, dataType: 'int', sequelizeType: 'INTEGER', allowNull: true, isPrimaryKey: false, ...patch,
    }) as EdgeModelColumn;
    render(
      <EdgeModelDesignerDatasheet
        columns={[column('id', { isPrimaryKey: true }), column('shape', { sequelizeType: 'ODD_TYPE' })]}
        nativeTypeOptions={['int']}
        readOnly={false}
        isLoading={false}
        focusColumnIndex={null}
        onFocusColumnHandled={vi.fn()}
        onUpdateColumn={vi.fn()}
        onRemoveColumn={vi.fn()}
      />,
    );
    const [locked, enabled] = screen.getAllByRole('button', { name: 'dataStudio.tableDesigner.removeColumn' });
    expect(locked).toBeDisabled();
    expect(enabled).toBeEnabled();
    expect(enabled.className).not.toContain('text-slate-300');
    expect(screen.getByText('ODD_TYPE')).toBeInTheDocument();
    expect(screen.queryByText('Select an item')).toBeNull();
  });
});

describe('EdgeModelDatasheetPanel', () => {
  it('shows only the failure when the rows did not load', () => {
    const refetch = vi.fn();
    state.sheet = {
      query: { isLoading: false, isFetching: false, refetch },
      sqlError: 'No connection',
      columns: [],
      rows: [],
      pkFields: [],
      fieldErrors: {},
      draftSql: '',
      commitSql: vi.fn(),
      setDraftSql: vi.fn(),
      pendingDeleteRow: null,
    };
    render(
      <EdgeModelDatasheetPanel
        panel={{ id: 'p', cascadeIndex: 0, zOrder: 1, context: { dataSourceName: 'Main', row: { name: 'orders' } } } as unknown as EdgeModelDatasheetPanelEntry}
        onClose={vi.fn()}
        onFocus={vi.fn()}
      />,
    );
    expect(screen.getAllByText('No connection')).toHaveLength(1);
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByText('dataStudio.datasheet.empty')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'errors.retry' }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });
});
