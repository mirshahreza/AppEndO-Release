import * as React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { DesignerChartToolbarConfig, DesignerChartToolbarSelectFilterConfig } from '../../../domain/component-designer/designerChartToolbarConfig';
import {
  buildDefaultChartToolbarConfig,
  normalizeDesignerChartToolbarConfig,
  resolveChartFilterStorePrefix,
} from '../../../domain/component-designer/designerChartToolbarConfig';
import { AppButton } from '../../../shared/ui/AppButton';
import { FormField, FormSection, UiCheckboxChoice, UiInput, UiSelect } from '../../../shared/ui';
import { TEXT_SECONDARY_CLASS } from '../../../shared/ui/neutralTones';
import { BindingDataFlowHint } from './BindingDataFlowHint';
import { useWizardText } from './bindingWizardParts';

type BindingChartFilterConfigStepProps = {
  nodeId: string;
  config: DesignerChartToolbarConfig;
  onChange: (config: DesignerChartToolbarConfig) => void;
  /** API response field names — used to suggest query param names */
  availableFields?: string[];
};

const COMMON_QUERY_PARAMS = ['search', 'q', 'query', 'status', 'type', 'category', 'from', 'to', 'dateFrom', 'dateTo', 'startDate', 'endDate'];

const buildParamOptions = (availableFields: string[]): string[] => {
  const merged = new Set<string>([...COMMON_QUERY_PARAMS, ...availableFields]);
  return Array.from(merged);
};

const createSelectFilter = (nodeId: string, index: number, availableFields: string[], allLabel: string): DesignerChartToolbarSelectFilterConfig => {
  const prefix = resolveChartFilterStorePrefix(nodeId);
  const suggestedParam = availableFields[index] ?? availableFields[0] ?? `filter${index + 1}`;
  // Bug found: `id` used to reuse `suggestedParam` directly — once `index >= availableFields.length`,
  // the fallback (`availableFields[0]`) is the SAME for every extra filter, so adding a second
  // Dropdown filter with fewer available fields than filters silently gave it the identical
  // `id`/`storePath` as an earlier filter — they'd overwrite each other's selection and desync
  // their highlighted option. `id` (and the storePath derived from it) must always be unique per
  // filter regardless of how many API fields are available; only the suggested label/query-param
  // name (which the user can freely edit) is allowed to repeat.
  const id = `filter-${index + 1}`;
  return {
    id,
    label: suggestedParam.charAt(0).toUpperCase() + suggestedParam.slice(1),
    apiParam: suggestedParam,
    storePath: `${prefix}.${id}`,
    options: [],
    placeholder: allLabel,
  };
};

export const BindingChartFilterConfigStep: React.FC<BindingChartFilterConfigStepProps> = ({
  nodeId,
  config,
  onChange,
  availableFields = [],
}) => {
  const { t, text } = useWizardText();
  const normalized = normalizeDesignerChartToolbarConfig(config.enabled === true ? config : buildDefaultChartToolbarConfig(nodeId, t('designer.binding.chartFilters.searchPlaceholder')), nodeId);
  const paramOptions = buildParamOptions(availableFields);

  const update = (patch: Partial<DesignerChartToolbarConfig>) => {
    onChange(normalizeDesignerChartToolbarConfig({
      ...normalized,
      ...patch,
      enabled: true,
      runtimeEnabled: patch.runtimeEnabled ?? true,
    }, nodeId));
  };

  const updateSelectFilter = (index: number, patch: Partial<DesignerChartToolbarSelectFilterConfig>) => {
    const next = [...(normalized.selectFilters ?? [])];
    next[index] = { ...next[index]!, ...patch };
    update({ selectFilters: next });
  };

  const updateSelectFilterOption = (
    filterIndex: number,
    optionIndex: number,
    patch: { value?: string; label?: string },
  ) => {
    const filter = normalized.selectFilters?.[filterIndex];
    if (!filter) return;
    const options = [...filter.options];
    options[optionIndex] = { ...options[optionIndex]!, ...patch };
    updateSelectFilter(filterIndex, { options });
  };

  return (
    <div className="space-y-3">
      <BindingDataFlowHint
        sourceLabel={t('designer.binding.chartFilters.hint.source')}
        targetLabel={t('designer.binding.chartFilters.hint.target')}
        description={t('designer.binding.chartFilters.hint.description')}
      />

      <FormSection title={t('designer.binding.chartFilters.behavior')} divided>
        <UiCheckboxChoice
          size="sm"
          checked={normalized.runtimeEnabled === true}
          onChange={(checked) => update({ runtimeEnabled: checked })}
        >
          {t('designer.binding.chartFilters.runtimeEnabled')}
        </UiCheckboxChoice>
        <UiCheckboxChoice
          size="sm"
          checked={normalized.refresh?.enabled === true}
          onChange={(checked) => update({ refresh: checked ? { enabled: true } : undefined })}
        >
          {t('designer.binding.chartFilters.showRefreshButton')}
        </UiCheckboxChoice>
      </FormSection>

      <FormSection title={t('designer.binding.chartFilters.searchFilter')} divided>
        <UiCheckboxChoice
          size="sm"
          checked={normalized.search?.enabled === true}
          onChange={(checked) => update({
            search: checked
              ? {
                enabled: true,
                placeholder: normalized.search?.placeholder ?? t('designer.binding.chartFilters.searchPlaceholder'),
                storePath: normalized.search?.storePath,
                apiParam: normalized.search?.apiParam ?? 'search',
                debounceMs: normalized.search?.debounceMs ?? 300,
              }
              : undefined,
          })}
        >
          {t('designer.binding.chartFilters.enableTextSearch')}
        </UiCheckboxChoice>

        {normalized.search?.enabled ? (
          <div className="grid gap-2 sm:grid-cols-3">
            <FormField label={t('designer.binding.chartFilters.queryParam')}>
              <UiSelect
                size="sm"
                ariaLabel={t('designer.binding.chartFilters.queryParam')}
                value={normalized.search.apiParam ?? 'search'}
                onChange={(event) => update({ search: { ...normalized.search!, apiParam: event.target.value } })}
              >
                {paramOptions.map((param) => (
                  <option key={param} value={param}>{param}</option>
                ))}
              </UiSelect>
            </FormField>
            <FormField label={t('designer.binding.chartFilters.placeholderText')}>
              <UiInput
                size="sm"
                ariaLabel={t('designer.binding.chartFilters.placeholderText')}
                value={normalized.search.placeholder ?? ''}
                onChange={(event) => update({ search: { ...normalized.search!, placeholder: event.target.value } })}
                placeholder={t('designer.binding.chartFilters.searchPlaceholder')}
              />
            </FormField>
            <FormField
              label={t('designer.binding.chartFilters.debounce')}
              hint={t('designer.binding.chartFilters.debounceHint')}
            >
              <UiInput
                size="sm"
                type="number"
                autoDir={false}
                ariaLabel={t('designer.binding.chartFilters.debounce')}
                value={normalized.search.debounceMs ?? 300}
                onChange={(event) => update({
                  search: {
                    ...normalized.search!,
                    debounceMs: Math.max(0, Number(event.target.value) || 0),
                  },
                })}
                placeholder="300"
              />
            </FormField>
          </div>
        ) : null}
      </FormSection>

      <FormSection title={t('designer.binding.chartFilters.dateRangeFilter')} divided>
        <UiCheckboxChoice
          size="sm"
          checked={normalized.dateRange?.enabled === true}
          onChange={(checked) => update({
            dateRange: checked
              ? {
                enabled: true,
                label: normalized.dateRange?.label ?? t('designer.binding.chartFilters.dateRangeLabel'),
                fromApiParam: normalized.dateRange?.fromApiParam ?? 'from',
                toApiParam: normalized.dateRange?.toApiParam ?? 'to',
                fromStorePath: normalized.dateRange?.fromStorePath,
                toStorePath: normalized.dateRange?.toStorePath,
              }
              : undefined,
          })}
        >
          {t('designer.binding.chartFilters.enableDateRange')}
        </UiCheckboxChoice>

        {normalized.dateRange?.enabled ? (
          <div className="grid gap-2 sm:grid-cols-2">
            <FormField label={t('designer.binding.chartFilters.fromParam')}>
              <UiSelect
                size="sm"
                ariaLabel={t('designer.binding.chartFilters.fromParam')}
                value={normalized.dateRange.fromApiParam ?? 'from'}
                onChange={(event) => update({ dateRange: { ...normalized.dateRange!, fromApiParam: event.target.value } })}
              >
                {paramOptions.map((param) => (
                  <option key={`from-${param}`} value={param}>{param}</option>
                ))}
              </UiSelect>
            </FormField>
            <FormField label={t('designer.binding.chartFilters.toParam')}>
              <UiSelect
                size="sm"
                ariaLabel={t('designer.binding.chartFilters.toParam')}
                value={normalized.dateRange.toApiParam ?? 'to'}
                onChange={(event) => update({ dateRange: { ...normalized.dateRange!, toApiParam: event.target.value } })}
              >
                {paramOptions.map((param) => (
                  <option key={`to-${param}`} value={param}>{param}</option>
                ))}
              </UiSelect>
            </FormField>
          </div>
        ) : null}
      </FormSection>

      {(normalized.selectFilters ?? []).map((filter, filterIndex) => (
        <FormSection
          key={filter.id}
          title={text('designer.binding.chartFilters.dropdownNumber', { number: filterIndex + 1 })}
          divided
          headerExtra={(
            <AppButton
              type="button"
              intent="destructive-soft"
              size="icon-sm"
              aria-label={text('designer.binding.chartFilters.removeFilter', { name: filter.label || filterIndex + 1 })}
              onClick={() => update({
                selectFilters: (normalized.selectFilters ?? []).filter((_, entryIndex) => entryIndex !== filterIndex),
              })}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden />
            </AppButton>
          )}
        >
          <div className="grid gap-2 sm:grid-cols-2">
            <FormField label={t('designer.binding.chartFilters.filterLabel')}>
              <UiInput
                size="sm"
                ariaLabel={t('designer.binding.chartFilters.filterLabel')}
                value={filter.label}
                onChange={(event) => updateSelectFilter(filterIndex, { label: event.target.value })}
                placeholder={t('designer.binding.chartFilters.filterLabelPlaceholder')}
              />
            </FormField>
            <FormField label={t('designer.binding.chartFilters.queryParam')}>
              <UiSelect
                size="sm"
                ariaLabel={t('designer.binding.chartFilters.queryParam')}
                value={filter.apiParam}
                onChange={(event) => updateSelectFilter(filterIndex, { apiParam: event.target.value })}
              >
                {paramOptions.map((param) => (
                  <option key={`${filter.id}-${param}`} value={param}>{param}</option>
                ))}
              </UiSelect>
            </FormField>
          </div>

          {filter.options.length === 0 ? (
            <p className={`ps-[4px] text-sm ${TEXT_SECONDARY_CLASS}`}>{t('designer.binding.chartFilters.optionsEmpty')}</p>
          ) : null}
          {filter.options.map((option, optionIndex) => (
            <div key={`${filter.id}-opt-${optionIndex}`} className="flex items-end gap-2">
              <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-2">
                <FormField label={t('designer.binding.chartFilters.optionValue')}>
                  <UiInput
                    size="sm"
                    ariaLabel={t('designer.binding.chartFilters.optionValue')}
                    autoDir={false}
                    dir="ltr"
                    value={option.value}
                    onChange={(event) => updateSelectFilterOption(filterIndex, optionIndex, { value: event.target.value })}
                    placeholder="active"
                  />
                </FormField>
                <FormField label={t('designer.binding.chartFilters.optionLabel')}>
                  <UiInput
                    size="sm"
                    ariaLabel={t('designer.binding.chartFilters.optionLabel')}
                    value={option.label}
                    onChange={(event) => updateSelectFilterOption(filterIndex, optionIndex, { label: event.target.value })}
                    placeholder={t('designer.binding.chartFilters.optionLabelPlaceholder')}
                  />
                </FormField>
              </div>
              <AppButton
                type="button"
                intent="destructive-soft"
                size="icon-sm"
                aria-label={text('designer.binding.chartFilters.removeOption', { name: option.label || option.value || optionIndex + 1 })}
                onClick={() => updateSelectFilter(filterIndex, {
                  options: filter.options.filter((_, i) => i !== optionIndex),
                })}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden />
              </AppButton>
            </div>
          ))}
          <div>
            <AppButton
              type="button"
              intent="secondary"
              size="sm"
              onClick={() => updateSelectFilter(filterIndex, {
                options: [...filter.options, { value: '', label: '' }],
              })}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden />
              {t('designer.binding.chartFilters.addOption')}
            </AppButton>
          </div>
        </FormSection>
      ))}

      <FormSection
        title={t('designer.binding.chartFilters.dropdownFilters')}
        hint={t('designer.binding.chartFilters.dropdownHint')}
        divided
      >
        <div>
          <AppButton
            type="button"
            intent="secondary"
            size="sm"
            onClick={() => update({
              selectFilters: [...(normalized.selectFilters ?? []), createSelectFilter(nodeId, (normalized.selectFilters ?? []).length, availableFields, t('designer.catalog.all'))],
            })}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden />
            {t('designer.binding.chartFilters.addFilter')}
          </AppButton>
        </div>
      </FormSection>
    </div>
  );
};
