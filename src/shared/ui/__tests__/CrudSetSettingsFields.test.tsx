/**
 * @vitest-environment jsdom
 */
import * as React from 'react';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as spec from '../../../domain/component-designer/crudSetSpec';
import usCultureTranslationBundle from '../../../core/system-extensions/culture-packs/us/bundle';
import irCultureTranslationBundle from '../../../core/system-extensions/culture-packs/ir/bundle';
import iqCultureTranslationBundle from '../../../core/system-extensions/culture-packs/iq/bundle';
import { CrudSetColumnPropertyFields } from '../CrudSetColumnFields';
import { CrudSetDialogFields } from '../CrudSetDialogFields';
import { CrudSetFilterBarFilterFields } from '../CrudSetFilterBarFields';
import { CrudSetGridFields } from '../CrudSetGridFields';
import { CrudSetKanbanFields } from '../CrudSetKanbanFields';
import { CrudSetPagingFields } from '../CrudSetPagingFields';
import { CrudSetSortingFields } from '../CrudSetSortingFields';

const lookups = vi.hoisted(() => ({ keys: new Set<string>() }));

vi.mock('../../../core/culture/CultureContext', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../../core/culture/CultureContext')>();
  return {
    ...original,
    useOptionalCultureT: () => {
      const t = original.useOptionalCultureT();
      return (key: string) => {
        lookups.keys.add(key);
        return t(key);
      };
    },
  };
});

afterEach(() => {
  cleanup();
  lookups.keys.clear();
});

const noop = () => undefined;

const column: spec.CrudSetGridColumn = {
  field: 'code',
  label: 'Code',
  conditionalFormat: [{ when: 'equals', value: 'a', background: spec.CRUD_SET_CONDITIONAL_DEFAULT_BACKGROUND }],
};

const renderAll = () => render(
  <>
    <CrudSetColumnPropertyFields column={column} fieldOptions={['code', 'title']} enableColumnLayout onChange={noop} />
    <CrudSetColumnPropertyFields
      column={{ ...column, secondaryField: 'title', visibleWhen: { field: 'title', equals: 'x' } }}
      fieldOptions={['code', 'title']}
      onChange={noop}
    />
    <CrudSetColumnPropertyFields column={{ field: 'photo', cellKind: 'image' }} onChange={noop} />
    <CrudSetColumnPropertyFields column={{ field: 'at', cellKind: 'date', transform: 'date-custom' }} onChange={noop} />
    <CrudSetColumnPropertyFields column={{ field: 'url', cellKind: 'link', transform: 'link-custom-label' }} onChange={noop} />
    <CrudSetColumnPropertyFields column={{ field: 'url', cellKind: 'link', transform: 'link-truncate' }} onChange={noop} />
    <CrudSetColumnPropertyFields column={{ field: 'note', cellKind: 'text', transform: 'text-truncate' }} onChange={noop} />
    {spec.CRUD_SET_VIEW_KINDS.map((viewKind) => (
      <CrudSetDialogFields
        key={viewKind}
        dialogs={{ viewKind, sidePanelShowTitle: true, sidePanelBackground: 'custom' }}
        onChange={noop}
      />
    ))}
    {spec.CRUD_SET_FILTER_BAR_CONTROL_TYPES.map((controlType) => (
      <CrudSetFilterBarFilterFields
        key={controlType}
        filter={{ id: 'f1', field: 'code', label: 'Code', controlType, options: [{ value: 'a', label: 'A' }] }}
        onChange={noop}
      />
    ))}
    <CrudSetGridFields grid={{ enableColumnLayout: true }} actions={{}} listBody="grid" onGridChange={noop} onActionsChange={noop} />
    {[true, false].map((flag) => (
      <CrudSetKanbanFields
        key={String(flag)}
        kanban={{ coloredColumns: flag, interactive: true, statusColumns: [{ value: 'todo' }] }}
        columns={[column]}
        onChange={noop}
      />
    ))}
    <CrudSetPagingFields paging={{ pattern: 'numbered' }} footerSort={{ enabled: true, onChange: noop }} onChange={noop} />
    <CrudSetSortingFields sorting={{}} columns={[{ ...column, sortable: false }]} showFooter={false} onChange={noop} />
  </>,
);

const OPTION_GROUPS: Record<string, readonly string[]> = {
  formPlacement: spec.CRUD_SET_FORM_PLACEMENTS,
  formControl: spec.CRUD_SET_FORM_CONTROLS,
  cellKind: spec.CRUD_SET_CELL_KINDS,
  imageMask: spec.CRUD_SET_IMAGE_MASKS,
  columnTransform: spec.CRUD_SET_COLUMN_TRANSFORMS,
};

describe('CRUD Set settings fields', () => {
  it('resolves every text in all three culture packs', () => {
    renderAll();
    const used = [
      ...[...lookups.keys].filter((key) => key.startsWith('crudSet.')),
      ...Object.entries(OPTION_GROUPS).flatMap(([group, values]) => (
        values.map((value) => `crudSet.fields.option.${group}.${value}`)
      )),
    ];
    expect(used.length).toBeGreaterThan(200);
    for (const bundle of [usCultureTranslationBundle, irCultureTranslationBundle, iqCultureTranslationBundle]) {
      const translations = bundle as Readonly<Record<string, string>>;
      expect(used.filter((key) => !translations[key])).toEqual([]);
    }
  });

  it('shows the unset choice instead of a blank select', () => {
    render(<CrudSetColumnPropertyFields column={{ field: 'code' }} fieldOptions={['code', 'title']} onChange={noop} />);
    expect(screen.getByRole('button', { name: /Show only when field for code/ })).toHaveTextContent('None');
    expect(screen.getByRole('button', { name: /Secondary field for code/ })).toHaveTextContent('None');
    expect(screen.getByRole('button', { name: /Hide on small screens for code/ })).toHaveTextContent('Always visible');
  });
});
