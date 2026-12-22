import * as React from 'react';
import type { GridColumnWizardRow } from '../../../domain/component-designer/designerDataGridColumns';
import { cn } from '../../../lib/utils';
import { AppSurfaceBox } from '../../../shared/ui/AppSurfaceBox';
import { UiCheckbox, UiInput } from '../../../shared/ui';
import {
  BORDER_DEFAULT_CLASS,
  DIVIDE_SUBTLE_CLASS,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SUBTLE_CLASS,
} from '../../../shared/ui/neutralTones';
import { useWizardText, WizardNotice } from './bindingWizardParts';

type BindingGridColumnConfigStepProps = {
  rows: GridColumnWizardRow[];
  onRowsChange: (rows: GridColumnWizardRow[]) => void;
};

/** On a phone the field key and the header input share one cell, one above the other. */
const ROW_GRID_CLASS = 'grid grid-cols-[2.5rem_minmax(0,1fr)_3.5rem_3.5rem] items-center gap-2 px-3 py-2 sm:grid-cols-[2.5rem_minmax(0,0.9fr)_minmax(0,1fr)_4rem_4rem]';

export const BindingGridColumnConfigStep: React.FC<BindingGridColumnConfigStepProps> = ({
  rows,
  onRowsChange,
}) => {
  const { t, text } = useWizardText();
  const enabledDataColumnCount = rows.filter((row) => row.enabled && !row.isAction).length;

  const updateRow = (index: number, patch: Partial<GridColumnWizardRow>) => {
    onRowsChange(rows.map((row, rowIndex) => (rowIndex === index ? { ...row, ...patch } : row)));
  };

  if (rows.length === 0) {
    return <WizardNotice tone="info">{t('designer.binding.gridWizard.noColumnsYet')}</WizardNotice>;
  }

  return (
    <AppSurfaceBox
      title={t('designer.binding.gridWizard.gridColumns')}
      headerExtra={(
        <span className={cn('text-xs', TEXT_MUTED_CLASS)}>
          {text('designer.binding.gridWizard.visibleCount', { count: enabledDataColumnCount })}
        </span>
      )}
      fill
      bodyClassName="!p-0"
    >
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className={cn(ROW_GRID_CLASS, 'shrink-0 border-b text-xs font-semibold', BORDER_DEFAULT_CLASS, TEXT_MUTED_CLASS)}>
          <span>{t('designer.binding.gridWizard.column.show')}</span>
          <div className="min-w-0 sm:contents">
            <span className="max-sm:hidden">{t('designer.binding.gridWizard.column.key')}</span>
            <span>{t('designer.binding.gridWizard.column.header')}</span>
          </div>
          <span className="text-center">{t('designer.binding.gridWizard.column.sort')}</span>
          <span className="text-center">{t('designer.binding.gridWizard.column.filter')}</span>
        </div>
        <div className={cn('min-h-0 flex-1 divide-y overflow-y-auto', DIVIDE_SUBTLE_CLASS)}>
          {rows.map((row, index) => {
            const name = row.label || row.key;
            return (
              <div
                key={`${row.isAction ? 'action' : 'field'}:${index}:${row.key}`}
                className={ROW_GRID_CLASS}
                data-grid-column-row=""
              >
                <UiCheckbox
                  checked={row.enabled}
                  disabled={row.isAction}
                  onChange={(event) => updateRow(index, { enabled: event.target.checked })}
                  ariaLabel={text('designer.binding.gridWizard.showColumn', { name })}
                />
                <div className="flex min-w-0 flex-col gap-1 sm:contents">
                  <span className={cn('min-w-0 truncate text-xs', row.enabled ? TEXT_DEFAULT_CLASS : TEXT_SUBTLE_CLASS)}>
                    <bdi className="font-mono">{row.key}</bdi>
                    {row.isAction ? (
                      <span className="ms-1.5 font-semibold text-violet-700">
                        {t('designer.binding.gridWizard.actionColumn')}
                      </span>
                    ) : null}
                  </span>
                  <UiInput
                    size="sm"
                    nested
                    className="min-w-0"
                    value={row.label}
                    disabled={!row.enabled || row.isAction}
                    onChange={(event) => updateRow(index, { label: event.target.value })}
                    ariaLabel={text('designer.binding.gridWizard.headerFor', { name: row.key })}
                  />
                </div>
                <div className="flex justify-center">
                  <UiCheckbox
                    checked={row.sort === true}
                    disabled={!row.enabled || row.isAction}
                    onChange={(event) => updateRow(index, { sort: event.target.checked ? true : undefined })}
                    ariaLabel={text('designer.binding.gridWizard.sortColumn', { name })}
                  />
                </div>
                <div className="flex justify-center">
                  <UiCheckbox
                    checked={row.filter === true}
                    disabled={!row.enabled || row.isAction}
                    onChange={(event) => updateRow(index, { filter: event.target.checked ? true : undefined })}
                    ariaLabel={text('designer.binding.gridWizard.filterColumn', { name })}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </AppSurfaceBox>
  );
};
