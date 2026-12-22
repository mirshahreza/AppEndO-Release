import React, { useMemo, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import type {
  ColumnFilterRole,
  EdgeModelDefinition,
  QueryPresetDefinition,
} from '../../../shared/api/contracts/data-api';
import {
  COLUMN_FILTER_ROLE_OPTIONS,
  DEFAULT_COLUMN_FILTER_ROLE,
} from '../../../shared/api/contracts/data-api';
import { humanizeColumnFieldName } from '../lib/resolveColumnDisplayName';
import {
  AppButton,
  FormSection,
  SectionEmptyState,
  UiSelect,
} from '../../../shared/ui';
import {
  BORDER_DEFAULT_CLASS,
  DIVIDE_SUBTLE_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_STRONG_CLASS,
} from '../../../shared/ui/neutralTones';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import { MODELER_CAPTION_CLASS } from '../../../shared/data-studio/modelerChipStyles';
import type { WhereField } from '../../../shared/ui/where-builder/whereBuilderModel';
import {
  QuerySurfacePresetEditDialog,
  presetApplicationLabelKey,
  presetVisibilityLabelKey,
} from './QuerySurfacePresetEditDialog';

type QuerySurfaceDefinitionsPanelProps = {
  model: EdgeModelDefinition;
  presets: QueryPresetDefinition[];
  onPresetsChange: (next: QueryPresetDefinition[]) => void;
  columnFilterRoles: Record<string, ColumnFilterRole>;
  onUpdateColumnFilterRole: (columnName: string, role: ColumnFilterRole) => void;
  whereFields: readonly WhereField[];
  /** True while the preset dialog is open above the host dialog. */
  onEditingChange?: (isEditing: boolean) => void;
};

const resolveFilterRole = (
  columnName: string,
  roles: Record<string, ColumnFilterRole>,
): ColumnFilterRole => roles[columnName] ?? DEFAULT_COLUMN_FILTER_ROLE;

export const QuerySurfaceDefinitionsPanel: React.FC<QuerySurfaceDefinitionsPanelProps> = ({
  model,
  presets,
  onPresetsChange,
  columnFilterRoles,
  onUpdateColumnFilterRole,
  whereFields,
  onEditingChange,
}) => {
  const t = useOptionalCultureT();
  const named = (key: string, name: string) => interpolateOperationsTemplate(t(key), { name });
  const [editingPreset, setEditingPreset] = useState<QueryPresetDefinition | null | 'new'>(null);

  const sortedPresets = useMemo(
    () => [...presets].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.label.localeCompare(b.label)),
    [presets],
  );

  const listFilterColumns = useMemo(
    () => model.columns.map((column) => ({
      name: column.name,
      label: humanizeColumnFieldName(column.name),
      role: resolveFilterRole(column.name, columnFilterRoles),
    })),
    [columnFilterRoles, model.columns],
  );

  const setEditing = (next: QueryPresetDefinition | null | 'new') => {
    setEditingPreset(next);
    onEditingChange?.(next !== null);
  };

  return (
    <div className="flex min-h-0 flex-col gap-4">
      <p className={MODELER_CAPTION_CLASS}>{t('dataStudio.listAccess.definitions.intro')}</p>

      <FormSection
        title={t('dataStudio.listAccess.definitions.presets')}
        count={sortedPresets.length}
        headerExtra={(
          <AppButton type="button" intent="secondary" size="sm" onClick={() => setEditing('new')}>
            <Plus className="h-3.5 w-3.5" />
            {t('dataStudio.listAccess.preset.add')}
          </AppButton>
        )}
      >
        {sortedPresets.length === 0 ? (
          <SectionEmptyState>{t('dataStudio.listAccess.definitions.presetsEmpty')}</SectionEmptyState>
        ) : (
          <ul className={cn('flex flex-col divide-y rounded-lg border', BORDER_DEFAULT_CLASS, DIVIDE_SUBTLE_CLASS)}>
            {sortedPresets.map((preset) => (
              <li key={preset.id} className="flex items-center justify-between gap-3 px-3 py-2">
                <div className="min-w-0">
                  <p className={cn('break-words text-sm font-semibold', TEXT_STRONG_CLASS)}>
                    <bdi>{preset.label}</bdi>
                  </p>
                  <p className={cn('flex flex-wrap gap-x-3 gap-y-0.5 text-xs', TEXT_MUTED_CLASS)}>
                    <bdi className="font-mono">{preset.id}</bdi>
                    <span>{t(presetApplicationLabelKey(preset.application))}</span>
                    <span className={preset.visibility === 'restricted' ? 'text-amber-800' : undefined}>
                      {t(presetVisibilityLabelKey(preset.visibility))}
                    </span>
                  </p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <AppButton
                    type="button"
                    intent="secondary"
                    size="icon-sm"
                    aria-label={named('dataStudio.listAccess.preset.editNamed', preset.label)}
                    title={named('dataStudio.listAccess.preset.editNamed', preset.label)}
                    onClick={() => setEditing(preset)}
                  >
                    <Pencil className="h-3.5 w-3.5 text-indigo-600" />
                  </AppButton>
                  <AppButton
                    type="button"
                    intent="secondary"
                    size="icon-sm"
                    aria-label={named('dataStudio.listAccess.preset.removeNamed', preset.label)}
                    title={named('dataStudio.listAccess.preset.removeNamed', preset.label)}
                    onClick={() => {
                      onPresetsChange(presets.filter((row) => row.id !== preset.id));
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                  </AppButton>
                </div>
              </li>
            ))}
          </ul>
        )}
      </FormSection>

      <FormSection
        title={t('dataStudio.listAccess.definitions.columns')}
        divided
        count={listFilterColumns.length}
      >
        <p className={MODELER_CAPTION_CLASS}>{t('dataStudio.listAccess.definitions.columnsHint')}</p>
        <ul className={cn('flex flex-col divide-y rounded-lg border', BORDER_DEFAULT_CLASS, DIVIDE_SUBTLE_CLASS)}>
          {listFilterColumns.map((row) => (
            <li key={row.name} className="grid grid-cols-1 items-center gap-2 px-3 py-2 sm:grid-cols-2">
              <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                <span className={cn('text-sm font-semibold', TEXT_STRONG_CLASS)}>{row.label}</span>
                <bdi className={cn('break-all font-mono text-xs', TEXT_MUTED_CLASS)}>{row.name}</bdi>
              </span>
              <UiSelect
                size="sm"
                value={row.role}
                ariaLabel={named('dataStudio.listAccess.definitions.roleFor', row.name)}
                onChange={(event) => {
                  onUpdateColumnFilterRole(row.name, event.target.value as ColumnFilterRole);
                }}
              >
                {COLUMN_FILTER_ROLE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {t(`dataStudio.listAccess.filterRole.${option.value}`)}
                  </option>
                ))}
              </UiSelect>
            </li>
          ))}
        </ul>
        <p className={MODELER_CAPTION_CLASS}>{t('dataStudio.listAccess.definitions.columnsSaveHint')}</p>
      </FormSection>

      <QuerySurfacePresetEditDialog
        open={editingPreset !== null}
        initial={editingPreset === 'new' ? null : editingPreset}
        existingIds={presets.map((preset) => preset.id)}
        whereFields={whereFields}
        onClose={() => setEditing(null)}
        onSave={(preset) => {
          const without = presets.filter((row) => row.id !== preset.id);
          onPresetsChange([...without, { ...preset, sortOrder: preset.sortOrder ?? (without.length + 1) * 10 }]);
        }}
      />
    </div>
  );
};
