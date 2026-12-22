import React, { useMemo } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import type { EdgeModelColumn } from '../../../shared/api/contracts/data-api';
import {
  RELATION_TARGET_FILTER_OP_OPTIONS,
  createEmptyRelationTargetFilterCondition,
  relationTargetFilterOpNeedsValue,
  type RelationTargetFilterCondition,
  type RelationTargetFilterOp,
} from '../../../shared/api/contracts/data-api';
import {
  AppButton,
  AppTableGrid,
  FieldHintTooltip,
  FormSection,
  NativeButton,
  UiInput,
  UiSelect,
  type AppTableGridColumnDef,
} from '../../../shared/ui';
import {
  APP_TABLE_GRID_ACTION_CELL_CLASS,
  APP_TABLE_GRID_ACTION_HEADER_CLASS,
  ICON_ACTION_BUTTON_SM_CLASS,
  ICON_ACTION_DELETE_CLASS,
} from '../../../shared/ui/surfaceClasses';
import { TEXT_MUTED_CLASS, TEXT_SUBTLE_CLASS } from '../../../shared/ui/neutralTones';
import { useDialogTableChrome } from './DialogParts';

type EdgeModelRelationTargetFilterEditorProps = {
  targetColumns: ReadonlyArray<Pick<EdgeModelColumn, 'name' | 'dataType'>>;
  value: ReadonlyArray<RelationTargetFilterCondition>;
  onChange: (next: RelationTargetFilterCondition[]) => void;
  /** Match sibling FormSection spacing in Relation Properties. */
  divided?: boolean;
};

type TargetFilterRow = RelationTargetFilterCondition & {
  rowKey: string;
  index: number;
};

const updateRow = (
  rows: ReadonlyArray<RelationTargetFilterCondition>,
  index: number,
  patch: Partial<RelationTargetFilterCondition>,
): RelationTargetFilterCondition[] => (
  rows.map((row, rowIndex) => (rowIndex === index ? { ...row, ...patch } : row))
);

export const EdgeModelRelationTargetFilterEditor: React.FC<
  EdgeModelRelationTargetFilterEditorProps
> = ({
  targetColumns,
  value,
  onChange,
  divided = true,
}) => {
  const t = useOptionalCultureT();
  const tableChrome = useDialogTableChrome();
  const tableRows = useMemo((): TargetFilterRow[] => (
    value.map((row, index) => ({
      ...row,
      index,
      rowKey: `target-filter-${index}`,
    }))
  ), [value]);

  const columns = useMemo((): AppTableGridColumnDef<TargetFilterRow>[] => {
    const numbered = (key: string, index: number) => (
      interpolateOperationsTemplate(t(key), { number: index + 1 })
    );
    return [
      {
        id: 'column',
        label: t('dataStudio.targetFilter.column'),
        isRowHeader: true,
        width: 200,
        sort: false,
        renderCell: (row) => (
          <UiSelect
            size="sm"
            className="block w-full min-w-0"
            value={row.column}
            onChange={(event) => {
              onChange(updateRow(value, row.index, { column: event.target.value }));
            }}
            ariaLabel={numbered('dataStudio.targetFilter.columnFor', row.index)}
          >
            <option value="">{t('dataStudio.relation.selectColumn')}</option>
            {targetColumns.map((column) => (
              <option key={column.name} value={column.name}>
                {column.name}
              </option>
            ))}
          </UiSelect>
        ),
      },
      {
        id: 'op',
        label: t('dataStudio.targetFilter.operator'),
        width: 140,
        sort: false,
        renderCell: (row) => (
          <UiSelect
            size="sm"
            className="block w-full min-w-0"
            value={row.op}
            onChange={(event) => {
              const op = event.target.value as RelationTargetFilterOp;
              onChange(updateRow(value, row.index, {
                op,
                value: relationTargetFilterOpNeedsValue(op) ? (row.value ?? '') : undefined,
              }));
            }}
            ariaLabel={numbered('dataStudio.targetFilter.operatorFor', row.index)}
          >
            {RELATION_TARGET_FILTER_OP_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {t(`dataStudio.targetFilter.op.${option.value}`)}
              </option>
            ))}
          </UiSelect>
        ),
      },
      {
        id: 'value',
        label: (
          <span className="inline-flex items-center gap-0.5">
            {t('dataStudio.targetFilter.value')}
            <FieldHintTooltip
              label={t('dataStudio.targetFilter.value')}
              hint={t('dataStudio.targetFilter.valueHint')}
            />
          </span>
        ),
        // Flexible — takes remaining width; other columns are fixed.
        cellClassName: 'min-w-0',
        sort: false,
        renderCell: (row) => {
          if (!relationTargetFilterOpNeedsValue(row.op)) {
            return (
              <span className={TEXT_SUBTLE_CLASS} aria-hidden="true">—</span>
            );
          }
          return (
            <UiInput
              size="sm"
              autoDir={false}
              dir="ltr"
              aiAssist={false}
              className="block w-full min-w-0 font-mono"
              value={row.value ?? ''}
              onChange={(event) => {
                onChange(updateRow(value, row.index, { value: event.target.value }));
              }}
              placeholder={row.op === 'in' ? 'a, b, c' : undefined}
              ariaLabel={numbered('dataStudio.targetFilter.valueFor', row.index)}
            />
          );
        },
      },
      {
        id: 'actions',
        label: '',
        width: 44,
        headerClassName: APP_TABLE_GRID_ACTION_HEADER_CLASS,
        cellClassName: APP_TABLE_GRID_ACTION_CELL_CLASS,
        sort: false,
        filter: false,
        renderCell: (row) => (
          <NativeButton
            type="button"
            className={`${ICON_ACTION_BUTTON_SM_CLASS} ${ICON_ACTION_DELETE_CLASS}`}
            aria-label={numbered('dataStudio.targetFilter.remove', row.index)}
            onClick={() => onChange(value.filter((_, rowIndex) => rowIndex !== row.index))}
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          </NativeButton>
        ),
      },
    ];
  }, [onChange, t, targetColumns, value]);

  return (
    <FormSection
      title={t('dataStudio.targetFilter.title')}
      hint={t('dataStudio.targetFilter.hint')}
      divided={divided}
      headerExtra={(
        <AppButton
          type="button"
          size="sm"
          intent="secondary"
          onClick={() => onChange([...value, createEmptyRelationTargetFilterCondition()])}
        >
          <Plus className="h-3.5 w-3.5" />
          {t('dataStudio.targetFilter.add')}
        </AppButton>
      )}
    >
      {tableRows.length > 0 ? (
        <AppTableGrid
          chrome="hero"
          size="xs"
          ariaLabel={t('dataStudio.targetFilter.title')}
          scrollOwner="panel"
          stickyHeader={false}
          columns={columns}
          rows={tableRows}
          getRowKey={(row) => row.rowKey}
          {...tableChrome}
          getCardRowActions={(row) => [{
            id: 'remove',
            label: interpolateOperationsTemplate(t('dataStudio.targetFilter.remove'), { number: (row as TargetFilterRow).index + 1 }),
            icon: <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />,
            intent: 'delete',
            cardLabeled: true,
            onClick: () => onChange(value.filter((_, rowIndex) => rowIndex !== (row as TargetFilterRow).index)),
          }]}
        />
      ) : (
        <p className={cn('text-xs', TEXT_MUTED_CLASS)}>
          {t('dataStudio.targetFilter.empty')}
        </p>
      )}
    </FormSection>
  );
};
