import React, { useMemo } from 'react';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import {
  CRUD_SET_ACTIONS_ALIGNS,
  CRUD_SET_GRID_CHROMES,
  CRUD_SET_GRID_DENSITIES,
  applyCrudSetGridChrome,
  crudSetActionsAlign,
  crudSetActionsMaxVisible,
  crudSetGridEffectiveBorderWidth,
  crudSetGridEffectiveMargin,
  crudSetGridCardBelow,
  crudSetGridChrome,
  crudSetGridColumnLayoutEnabled,
  crudSetGridDensity,
  crudSetGridEmptyMessage,
  crudSetGridFillHeight,
  crudSetGridLoadingMessage,
  crudSetGridPresentation,
  crudSetGridSelection,
  crudSetGridShowColumnLayoutControl,
  crudSetGridStickyHeader,
  isCrudSetActionsAlign,
  isCrudSetGridChrome,
  isCrudSetGridDensity,
  isCrudSetGridSelectionMode,
  isCrudSetMaxVisibleActions,
  CRUD_SET_GRID_SELECTION_MODES,
  type CrudSetActionsConfig,
  type CrudSetGridConfig,
  type CrudSetListBodyKind,
} from '../../domain/component-designer/crudSetSpec';
import {
  crudSetGridPatchFromPresentationFields,
  gridPresentationFieldsFromCrudSetGrid,
} from '../lib/gridPresentationConfigBridge';
import { GridPresentationFields, GridRowActionsFields } from './GridPresentationFields';
import { FormField } from './FormSection';
import { CrudSetConfigCheckbox } from './CrudSetConfigCheckbox';
import { UiSelect } from './HeroFieldControls';
import { UiInput } from './ai-field-assist/AiAssistInput';

export type CrudSetGridFieldsProps = {
  grid: CrudSetGridConfig;
  actions: CrudSetActionsConfig;
  listBody: CrudSetListBodyKind;
  onGridChange: (next: CrudSetGridConfig) => void;
  onActionsChange: (next: CrudSetActionsConfig) => void;
  fieldClassName?: string;
  selectClassName?: string;
};

/** AppTableGrid + AppGridRowActions chrome for the CRUD Set wizard and living sample. */
export const CrudSetGridFields: React.FC<CrudSetGridFieldsProps> = ({
  grid,
  actions,
  listBody,
  onGridChange,
  onActionsChange,
  fieldClassName,
  selectClassName,
}) => {
  const t = useOptionalCultureT();
  const spec = { listBody, grid, actions };
  const tree = listBody === 'tree-grid';
  const patchGrid = (partial: Partial<CrudSetGridConfig>) => onGridChange({ ...grid, ...partial });
  const patchActions = (partial: Partial<CrudSetActionsConfig>) => (
    onActionsChange({ ...actions, ...partial })
  );
  const presentationConfig = useMemo(
    () => gridPresentationFieldsFromCrudSetGrid(grid, {
      presentation: crudSetGridPresentation(spec),
      cardBelow: crudSetGridCardBelow(spec),
    }),
    [grid, spec],
  );

  return (
    <>
      <FormField label={t('crudSet.fields.grid.gridChrome')} className={fieldClassName} reserveHintSlot={false}>
        <UiSelect
          size="sm"
          className={selectClassName}
          value={crudSetGridChrome(spec)}
          onChange={(event) => {
            if (isCrudSetGridChrome(event.target.value)) {
              onGridChange(applyCrudSetGridChrome(grid, event.target.value));
            }
          }}
          ariaLabel={t('crudSet.fields.grid.gridChrome')}
        >
          {CRUD_SET_GRID_CHROMES.map((item) => (
            <option key={item} value={item}>{t(`crudSet.fields.option.gridChrome.${item}`)}</option>
          ))}
        </UiSelect>
      </FormField>
      <FormField label={t('crudSet.fields.grid.density')} className={fieldClassName} reserveHintSlot={false}>
        <UiSelect
          size="sm"
          className={selectClassName}
          value={crudSetGridDensity(spec)}
          onChange={(event) => {
            if (isCrudSetGridDensity(event.target.value)) {
              patchGrid({ density: event.target.value });
            }
          }}
          ariaLabel={t('crudSet.fields.grid.density')}
        >
          {CRUD_SET_GRID_DENSITIES.map((item) => (
            <option key={item} value={item}>{t(`crudSet.fields.option.gridDensity.${item}`)}</option>
          ))}
        </UiSelect>
      </FormField>
      <CrudSetConfigCheckbox
        label={t('crudSet.fields.grid.fillHeight')}
        checked={crudSetGridFillHeight(spec)}
        fieldClassName={fieldClassName}
        selectClassName={selectClassName}
        onChange={(checked) => patchGrid({ fillHeight: checked })}
      />
      <CrudSetConfigCheckbox
        label={t('crudSet.fields.grid.stickyHeader')}
        checked={crudSetGridStickyHeader(spec)}
        fieldClassName={fieldClassName}
        selectClassName={selectClassName}
        onChange={(checked) => patchGrid({ stickyHeader: checked })}
      />
      <GridPresentationFields
        variant={tree ? 'tree' : 'grid'}
        config={presentationConfig}
        onChange={(patch) => patchGrid(crudSetGridPatchFromPresentationFields(patch, grid))}
        chrome={{
          fieldClassName,
          selectClassName,
          useSections: false,
        }}
      />
      <FormField label={t('crudSet.fields.grid.selection')} className={fieldClassName} reserveHintSlot={false}>
        <UiSelect
          size="sm"
          className={selectClassName}
          value={crudSetGridSelection(spec)}
          onChange={(event) => {
            if (isCrudSetGridSelectionMode(event.target.value)) {
              patchGrid({ selection: event.target.value });
            }
          }}
          ariaLabel={t('crudSet.fields.grid.selection')}
        >
          {CRUD_SET_GRID_SELECTION_MODES.map((item) => (
            <option key={item} value={item}>{t(`crudSet.fields.option.gridSelectionMode.${item}`)}</option>
          ))}
        </UiSelect>
      </FormField>
      <CrudSetConfigCheckbox
        label={t('crudSet.fields.grid.columnLayout')}
        checked={crudSetGridColumnLayoutEnabled(spec)}
        fieldClassName={fieldClassName}
        selectClassName={selectClassName}
        onChange={(checked) => patchGrid({
          enableColumnLayout: checked,
          showColumnLayoutControl: checked
            ? (grid.showColumnLayoutControl ?? false)
            : false,
        })}
      />
      {crudSetGridColumnLayoutEnabled(spec) ? (
        <CrudSetConfigCheckbox
          label={t('crudSet.fields.grid.layoutControl')}
          checked={crudSetGridShowColumnLayoutControl(spec)}
          fieldClassName={fieldClassName}
          selectClassName={selectClassName}
          onChange={(checked) => patchGrid({ showColumnLayoutControl: checked })}
        />
      ) : null}
      <FormField label={t('crudSet.fields.grid.emptyMessage')} className={fieldClassName} reserveHintSlot={false}>
        <UiInput
          size="sm"
          autoDir={false}
          value={grid.emptyMessage ?? crudSetGridEmptyMessage(spec)}
          onChange={(event) => patchGrid({ emptyMessage: event.target.value })}
          ariaLabel={t('crudSet.fields.grid.emptyMessage')}
        />
      </FormField>
      <FormField label={t('crudSet.fields.grid.loadingMessage')} className={fieldClassName} reserveHintSlot={false}>
        <UiInput
          size="sm"
          autoDir={false}
          value={grid.loadingMessage ?? crudSetGridLoadingMessage(spec)}
          onChange={(event) => patchGrid({ loadingMessage: event.target.value })}
          ariaLabel={t('crudSet.fields.grid.loadingMessage')}
        />
      </FormField>
      <FormField label={t('crudSet.fields.grid.accessibleName')} className={fieldClassName} reserveHintSlot={false}>
        <UiInput
          size="sm"
          autoDir={false}
          value={grid.ariaLabel ?? ''}
          onChange={(event) => patchGrid({ ariaLabel: event.target.value })}
          ariaLabel={t('crudSet.fields.grid.accessibleName')}
        />
      </FormField>
      <FormField label={t('crudSet.fields.grid.marginPx')} className={fieldClassName} reserveHintSlot={false}>
        <UiInput
          size="sm"
          autoDir={false}
          value={grid.margin != null && Number.isFinite(grid.margin)
            ? String(grid.margin)
            : String(crudSetGridEffectiveMargin(spec))}
          onChange={(event) => {
            const parsed = Number(event.target.value);
            patchGrid({ margin: Number.isFinite(parsed) ? parsed : 0 });
          }}
          ariaLabel={t('crudSet.fields.grid.marginPx')}
        />
      </FormField>
      <FormField label={t('crudSet.fields.grid.borderWidthPx')} className={fieldClassName} reserveHintSlot={false}>
        <UiInput
          size="sm"
          autoDir={false}
          value={grid.borderWidth != null && Number.isFinite(grid.borderWidth)
            ? String(grid.borderWidth)
            : String(crudSetGridEffectiveBorderWidth(spec))}
          onChange={(event) => {
            const parsed = Number(event.target.value);
            patchGrid({ borderWidth: Number.isFinite(parsed) ? parsed : 0 });
          }}
          ariaLabel={t('crudSet.fields.grid.borderWidthPx')}
        />
      </FormField>
      <GridRowActionsFields
        config={{
          rowActions: true,
          maxVisibleActions: crudSetActionsMaxVisible(spec),
        }}
        onChange={(patch) => {
          if (patch.maxVisibleActions != null && isCrudSetMaxVisibleActions(patch.maxVisibleActions)) {
            patchActions({ maxVisible: patch.maxVisibleActions });
          }
        }}
        chrome={{ fieldClassName, selectClassName, useSections: false }}
      />
      <FormField label={t('crudSet.fields.grid.actionsAlign')} className={fieldClassName} reserveHintSlot={false}>
        <UiSelect
          size="sm"
          className={selectClassName}
          value={crudSetActionsAlign(spec)}
          onChange={(event) => {
            if (isCrudSetActionsAlign(event.target.value)) {
              patchActions({ align: event.target.value });
            }
          }}
          ariaLabel={t('crudSet.fields.grid.actionsAlign')}
        >
          {CRUD_SET_ACTIONS_ALIGNS.map((item) => (
            <option key={item} value={item}>{t(`crudSet.fields.option.actionsAlign.${item}`)}</option>
          ))}
        </UiSelect>
      </FormField>
    </>
  );
};
