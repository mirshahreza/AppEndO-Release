import * as React from 'react';
import { ChevronDown, Plus, Trash2 } from 'lucide-react';
import type {
  ChartSeriesAggregation,
  DesignerChartBarLineFieldMapping,
  DesignerChartFieldMapping,
  DesignerChartMappingType,
  DesignerChartPieGaugeFieldMapping,
  DesignerChartSparklineFieldMapping,
  DesignerChartValueField,
} from '../../../domain/component-designer/bindingChartEngine';
import { resolveDefaultSeriesColor } from '../../../domain/component-designer/bindingChartEngine';
import { UiColorField } from '../../../components/ui/UiColorField';
import { AppButton } from '../../../shared/ui/AppButton';
import { NativeButton } from '../../../shared/ui/NativeButton';
import { FormField, FormSection, UiInput, UiSelect } from '../../../shared/ui';
import { BindingDataFlowHint } from './BindingDataFlowHint';
import { useWizardText } from './bindingWizardParts';

type BindingChartFieldMappingStepProps = {
  availableFields: string[];
  mapping: DesignerChartFieldMapping;
  chartType: DesignerChartMappingType;
  onChange: (mapping: DesignerChartFieldMapping) => void;
  dataSourceOptions?: Array<{ id: string; name: string }>;
  allowComparisonSeries?: boolean;
};

const AGGREGATIONS: readonly ChartSeriesAggregation[] = ['sum', 'avg', 'count', 'min', 'max', 'none'];

/** Saved into the chart document, so it is not a translated label. */
const DEFAULT_COMPARISON_LABEL = 'Previous period';

const updateValueField = (
  mapping: DesignerChartBarLineFieldMapping,
  index: number,
  patch: Partial<DesignerChartValueField>,
): DesignerChartBarLineFieldMapping => ({
  ...mapping,
  valueFields: mapping.valueFields.map((entry, entryIndex) => (
    entryIndex === index ? { ...entry, ...patch } : entry
  )),
});

const syncSeriesKey = (apiField: string): string => apiField.trim();

const ensureBarLineMapping = (
  mapping: DesignerChartFieldMapping,
  chartType: 'bar' | 'line',
): DesignerChartBarLineFieldMapping => {
  if (mapping.chartType === 'bar' || mapping.chartType === 'line') {
    return { ...mapping, chartType };
  }
  if (mapping.chartType === 'pie' || mapping.chartType === 'donut' || mapping.chartType === 'gauge') {
    return {
      chartType,
      categoryField: mapping.labelField,
      categoryAs: 'label',
      valueFields: [{
        field: mapping.valueField,
        label: mapping.valueField,
        seriesKey: mapping.valueField,
        color: resolveDefaultSeriesColor(0),
        aggregation: 'sum',
      }],
    };
  }

  const sparkValue = mapping.chartType === 'sparkline' ? mapping.valueField : 'value';
  return {
    chartType,
    categoryField: 'label',
    categoryAs: 'label',
    valueFields: [{
      field: sparkValue,
      label: sparkValue,
      seriesKey: sparkValue,
      color: resolveDefaultSeriesColor(0),
      aggregation: 'sum',
    }],
  };
};

const ensurePieGaugeMapping = (
  mapping: DesignerChartFieldMapping,
  chartType: 'pie' | 'donut' | 'gauge',
): DesignerChartPieGaugeFieldMapping => {
  if (mapping.chartType === 'pie' || mapping.chartType === 'donut' || mapping.chartType === 'gauge') {
    return { ...mapping, chartType };
  }
  if (mapping.chartType === 'bar' || mapping.chartType === 'line') {
    return {
      chartType,
      labelField: mapping.categoryField,
      valueField: mapping.valueFields[0]?.field ?? 'value',
      ...(chartType === 'gauge' ? { gaugeMin: 0, gaugeMax: 100 } : {}),
    };
  }
  const sparkValue = mapping.chartType === 'sparkline' ? mapping.valueField : 'value';
  return {
    chartType,
    labelField: 'label',
    valueField: sparkValue,
    ...(chartType === 'gauge' ? { gaugeMin: 0, gaugeMax: 100 } : {}),
  };
};

const ensureSparklineMapping = (mapping: DesignerChartFieldMapping): DesignerChartSparklineFieldMapping => {
  if (mapping.chartType === 'sparkline') {
    return mapping;
  }
  if (mapping.chartType === 'bar' || mapping.chartType === 'line') {
    return {
      chartType: 'sparkline',
      valueField: mapping.valueFields[0]?.field ?? 'value',
      ...(mapping.valueFields[1] ? { compareField: mapping.valueFields[1].field } : {}),
    };
  }
  if (mapping.chartType === 'pie' || mapping.chartType === 'donut' || mapping.chartType === 'gauge') {
    return { chartType: 'sparkline', valueField: mapping.valueField };
  }
  return { chartType: 'sparkline', valueField: 'value' };
};

const BarLineMappingForm: React.FC<{
  availableFields: string[];
  mapping: DesignerChartBarLineFieldMapping;
  onChange: (mapping: DesignerChartBarLineFieldMapping) => void;
  dataSourceOptions?: Array<{ id: string; name: string }>;
  allowComparisonSeries?: boolean;
}> = ({ availableFields, mapping, onChange, dataSourceOptions = [], allowComparisonSeries = false }) => {
  const { t, text } = useWizardText();
  const [showAdvanced, setShowAdvanced] = React.useState(false);
  const categoryOptions = availableFields.length > 0 ? availableFields : [mapping.categoryField];
  const numericFieldOptions = availableFields.filter((field) => field !== mapping.categoryField);

  const previewSummary = mapping.valueFields
    .map((entry) => {
      const agg = entry.aggregation && entry.aggregation !== 'none'
        ? ` (${t(`designer.binding.chartMapping.aggregation.${entry.aggregation}`)})`
        : '';
      return `${entry.label?.trim() || entry.field}${agg}`;
    })
    .join(' · ');

  return (
    <div className="space-y-3">
      <BindingDataFlowHint
        sourceLabel={t('designer.binding.vizMapping.tree.source')}
        targetLabel={t(mapping.chartType === 'line'
          ? 'designer.binding.chartMapping.type.line'
          : 'designer.binding.chartMapping.type.bar')}
        description={[
          t('designer.binding.chartMapping.barLineHint'),
          previewSummary ? text('designer.binding.chartMapping.seriesPreview', { series: previewSummary }) : '',
        ].filter(Boolean).join(' ')}
      />

      <FormField label={t('designer.binding.chartMapping.category')}>
        <UiSelect
          size="sm"
          ariaLabel={t('designer.binding.chartMapping.category')}
          value={mapping.categoryField}
          onChange={(event) => onChange({ ...mapping, categoryField: event.target.value })}
        >
          {categoryOptions.map((field) => (
            <option key={field} value={field}>{field}</option>
          ))}
        </UiSelect>
      </FormField>

      {mapping.valueFields.map((series, index) => (
        <FormSection
          key={`series-${index}`}
          title={text('designer.binding.chartMapping.seriesNumber', { number: index + 1 })}
          hint={index === 0 ? t('designer.binding.chartMapping.seriesHint') : undefined}
          divided
          headerExtra={(
            <AppButton
              type="button"
              intent="destructive-soft"
              size="icon-sm"
              disabled={mapping.valueFields.length <= 1}
              aria-label={text('designer.binding.chartMapping.removeSeries', { name: series.label || series.field })}
              onClick={() => onChange({
                ...mapping,
                valueFields: mapping.valueFields.filter((_, entryIndex) => entryIndex !== index),
              })}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden />
            </AppButton>
          )}
        >
          <div className="grid gap-2 sm:grid-cols-2">
            <FormField label={t('designer.binding.vizMapping.apiField')}>
              <UiSelect
                size="sm"
                ariaLabel={t('designer.binding.vizMapping.apiField')}
                value={series.field}
                onChange={(event) => {
                  const field = event.target.value;
                  onChange(updateValueField(mapping, index, {
                    field,
                    seriesKey: syncSeriesKey(field),
                    label: series.label?.trim() ? series.label : field,
                  }));
                }}
              >
                {(numericFieldOptions.length > 0 ? numericFieldOptions : [series.field]).map((field) => (
                  <option key={field} value={field}>{field}</option>
                ))}
              </UiSelect>
            </FormField>
            <FormField label={t('designer.binding.chartMapping.legendLabel')}>
              <UiInput
                size="sm"
                ariaLabel={t('designer.binding.chartMapping.legendLabel')}
                value={series.label ?? series.field}
                onChange={(event) => onChange(updateValueField(mapping, index, { label: event.target.value }))}
              />
            </FormField>
            <FormField
              label={t('designer.binding.chartMapping.aggregation')}
              hint={t('designer.binding.chartMapping.aggregationHint')}
            >
              <UiSelect
                size="sm"
                ariaLabel={t('designer.binding.chartMapping.aggregation')}
                value={series.aggregation ?? 'sum'}
                onChange={(event) => onChange(updateValueField(mapping, index, {
                  aggregation: event.target.value as ChartSeriesAggregation,
                }))}
              >
                {AGGREGATIONS.map((value) => (
                  <option key={value} value={value}>{t(`designer.binding.chartMapping.aggregation.${value}`)}</option>
                ))}
              </UiSelect>
            </FormField>
            <FormField label={t('designer.binding.chartMapping.color')}>
              <UiColorField
                value={series.color ?? resolveDefaultSeriesColor(index)}
                onChange={(color) => onChange(updateValueField(mapping, index, { color }))}
                ariaLabel={text('designer.binding.chartMapping.colorFor', { name: series.label ?? series.field })}
              />
            </FormField>
          </div>
        </FormSection>
      ))}

      <AppButton
        type="button"
        intent="secondary"
        size="sm"
        onClick={() => {
          const nextField = numericFieldOptions.find((field) => !mapping.valueFields.some((entry) => entry.field === field)) ?? 'value';
          const nextIndex = mapping.valueFields.length;
          onChange({
            ...mapping,
            valueFields: [...mapping.valueFields, {
              field: nextField,
              seriesKey: syncSeriesKey(nextField),
              label: nextField,
              color: resolveDefaultSeriesColor(nextIndex),
              aggregation: 'sum',
            }],
          });
        }}
      >
        <Plus className="h-3.5 w-3.5" aria-hidden />
        {t('designer.binding.chartMapping.addSeries')}
      </AppButton>

      <NativeButton
        className="flex items-center gap-1 py-1 ps-[4px] text-xs font-semibold text-primary-700 hover:underline"
        aria-expanded={showAdvanced}
        onClick={() => setShowAdvanced((current) => !current)}
      >
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showAdvanced ? 'rotate-180' : ''}`} aria-hidden />
        {t('designer.binding.chartMapping.advanced')}
      </NativeButton>

      {showAdvanced ? (
        <div className="space-y-2">
          <FormField label={t('designer.binding.chartMapping.categoryKey')}>
            <UiInput
              size="sm"
              value={mapping.categoryAs ?? 'label'}
              onChange={(event) => onChange({ ...mapping, categoryAs: event.target.value })}
              placeholder="label"
              className="font-mono"
              autoDir={false}
            />
          </FormField>
          <FormField label={t('designer.binding.chartMapping.seriesGroup')}>
            <UiSelect
              size="sm"
              value={mapping.seriesGroupField ?? ''}
              onChange={(event) => onChange({
                ...mapping,
                seriesGroupField: event.target.value.trim() || undefined,
              })}
            >
              <option value="">{t('designer.binding.wizard.none')}</option>
              {availableFields.filter((field) => field !== mapping.categoryField).map((field) => (
                <option key={field} value={field}>{field}</option>
              ))}
            </UiSelect>
          </FormField>
        </div>
      ) : null}

      {allowComparisonSeries ? (
        <FormSection
          title={t('designer.binding.chartMapping.comparison')}
          hint={t('designer.binding.chartMapping.comparisonHint')}
          divided
        >
          <FormField label={t('designer.binding.chartMapping.comparisonSource')}>
            <UiSelect
              size="sm"
              value={mapping.comparisonSeries?.dataSourceRef ?? ''}
              onChange={(event) => {
                const dataSourceRef = event.target.value.trim();
                if (!dataSourceRef) {
                  onChange({ ...mapping, comparisonSeries: undefined });
                  return;
                }
                onChange({
                  ...mapping,
                  comparisonSeries: {
                    dataSourceRef,
                    label: mapping.comparisonSeries?.label?.trim() || DEFAULT_COMPARISON_LABEL,
                  },
                });
              }}
            >
              <option value="">{t('designer.binding.wizard.none')}</option>
              {dataSourceOptions.map((source) => (
                <option key={source.id} value={source.id}>{source.name}</option>
              ))}
            </UiSelect>
          </FormField>
          {mapping.comparisonSeries?.dataSourceRef ? (
            <FormField label={t('designer.binding.chartMapping.comparisonLabel')}>
              <UiInput
                size="sm"
                value={mapping.comparisonSeries.label}
                onChange={(event) => onChange({
                  ...mapping,
                  comparisonSeries: {
                    dataSourceRef: mapping.comparisonSeries!.dataSourceRef,
                    label: event.target.value.trim() || DEFAULT_COMPARISON_LABEL,
                  },
                })}
                placeholder={DEFAULT_COMPARISON_LABEL}
              />
            </FormField>
          ) : null}
        </FormSection>
      ) : null}
    </div>
  );
};

const PieGaugeMappingForm: React.FC<{
  availableFields: string[];
  mapping: DesignerChartPieGaugeFieldMapping;
  onChange: (mapping: DesignerChartPieGaugeFieldMapping) => void;
}> = ({ availableFields, mapping, onChange }) => {
  const { t } = useWizardText();
  const fieldOptions = availableFields.length > 0 ? availableFields : [mapping.labelField, mapping.valueField];
  const isGauge = mapping.chartType === 'gauge';

  return (
    <div className="space-y-3">
      <BindingDataFlowHint
        sourceLabel={t('designer.binding.vizMapping.tree.source')}
        targetLabel={t(`designer.binding.chartMapping.type.${mapping.chartType}`)}
        description={t(isGauge ? 'designer.binding.chartMapping.gaugeHint' : 'designer.binding.chartMapping.pieHint')}
      />

      <FormField label={t('designer.binding.vizMapping.labelField')}>
        <UiSelect
          size="sm"
          value={mapping.labelField}
          onChange={(event) => onChange({ ...mapping, labelField: event.target.value })}
        >
          {fieldOptions.map((field) => (
            <option key={field} value={field}>{field}</option>
          ))}
        </UiSelect>
      </FormField>

      <FormField label={t('designer.binding.chartMapping.valueField')}>
        <UiSelect
          size="sm"
          value={mapping.valueField}
          onChange={(event) => onChange({ ...mapping, valueField: event.target.value })}
        >
          {fieldOptions.map((field) => (
            <option key={field} value={field}>{field}</option>
          ))}
        </UiSelect>
      </FormField>

      {isGauge ? (
        <FormSection title={t('designer.binding.chartMapping.gaugeRange')} divided>
          <div className="grid grid-cols-2 gap-2">
            <FormField label={t('designer.binding.chartMapping.min')}>
              <UiInput
                size="sm"
                type="number"
                value={String(mapping.gaugeMin ?? 0)}
                onChange={(event) => onChange({
                  ...mapping,
                  gaugeMin: event.target.value.trim().length === 0 ? undefined : Number(event.target.value),
                })}
                autoDir={false}
              />
            </FormField>
            <FormField label={t('designer.binding.chartMapping.max')}>
              <UiInput
                size="sm"
                type="number"
                value={String(mapping.gaugeMax ?? 100)}
                onChange={(event) => onChange({
                  ...mapping,
                  gaugeMax: event.target.value.trim().length === 0 ? undefined : Number(event.target.value),
                })}
                autoDir={false}
              />
            </FormField>
          </div>
          <FormField label={t('designer.binding.chartMapping.thresholds')}>
            <UiInput
              size="sm"
              value={mapping.gaugeThresholds ? JSON.stringify(mapping.gaugeThresholds) : ''}
              onChange={(event) => {
                const raw = event.target.value.trim();
                if (!raw) {
                  onChange({ ...mapping, gaugeThresholds: undefined });
                  return;
                }
                try {
                  const parsed = JSON.parse(raw) as Array<{ value: number; color: string }>;
                  if (Array.isArray(parsed)) {
                    onChange({
                      ...mapping,
                      gaugeThresholds: parsed.filter((entry) => (
                        typeof entry?.value === 'number' && typeof entry?.color === 'string'
                      )),
                    });
                  }
                } catch {
                  // Keep typing; commit only valid JSON
                }
              }}
              placeholder='[{"value":70,"color":"orange"}]'
              className="font-mono"
              autoDir={false}
            />
          </FormField>
        </FormSection>
      ) : null}
    </div>
  );
};

const SparklineMappingForm: React.FC<{
  availableFields: string[];
  mapping: DesignerChartSparklineFieldMapping;
  onChange: (mapping: DesignerChartSparklineFieldMapping) => void;
}> = ({ availableFields, mapping, onChange }) => {
  const { t } = useWizardText();
  const fieldOptions = availableFields.length > 0 ? availableFields : [mapping.valueField];

  return (
    <div className="space-y-3">
      <BindingDataFlowHint
        sourceLabel={t('designer.binding.vizMapping.tree.source')}
        targetLabel={t('designer.binding.chartMapping.type.sparkline')}
        description={t('designer.binding.chartMapping.sparklineHint')}
      />

      <FormField label={t('designer.binding.chartMapping.valueField')}>
        <UiSelect
          size="sm"
          value={mapping.valueField}
          onChange={(event) => onChange({ ...mapping, valueField: event.target.value })}
        >
          {fieldOptions.map((field) => (
            <option key={field} value={field}>{field}</option>
          ))}
        </UiSelect>
      </FormField>

      <FormField label={t('designer.binding.chartMapping.compareField')}>
        <UiSelect
          size="sm"
          value={mapping.compareField ?? ''}
          onChange={(event) => onChange({
            ...mapping,
            compareField: event.target.value.trim() || undefined,
          })}
        >
          <option value="">{t('designer.binding.wizard.none')}</option>
          {fieldOptions.filter((field) => field !== mapping.valueField).map((field) => (
            <option key={field} value={field}>{field}</option>
          ))}
        </UiSelect>
      </FormField>
    </div>
  );
};

export const BindingChartFieldMappingStep: React.FC<BindingChartFieldMappingStepProps> = ({
  availableFields,
  mapping,
  chartType,
  onChange,
  dataSourceOptions,
  allowComparisonSeries,
}) => {
  const lastAlignedTypeRef = React.useRef<DesignerChartMappingType | null>(null);

  React.useEffect(() => {
    if (lastAlignedTypeRef.current === chartType && mapping.chartType === chartType) {
      return;
    }
    lastAlignedTypeRef.current = chartType;
    if (mapping.chartType === chartType) {
      return;
    }
    if (chartType === 'bar' || chartType === 'line') {
      onChange(ensureBarLineMapping(mapping, chartType));
      return;
    }
    if (chartType === 'pie' || chartType === 'donut' || chartType === 'gauge') {
      onChange(ensurePieGaugeMapping(mapping, chartType));
      return;
    }
    onChange(ensureSparklineMapping(mapping));
    // Only realign when the wizard's chart type target changes — not on every mapping edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional
  }, [chartType]);

  if (chartType === 'sparkline') {
    const spark = mapping.chartType === 'sparkline' ? mapping : ensureSparklineMapping(mapping);
    return (
      <SparklineMappingForm
        availableFields={availableFields}
        mapping={spark}
        onChange={onChange}
      />
    );
  }

  if (chartType === 'pie' || chartType === 'donut' || chartType === 'gauge') {
    const pie = (
      mapping.chartType === 'pie' || mapping.chartType === 'donut' || mapping.chartType === 'gauge'
    ) && mapping.chartType === chartType
      ? mapping
      : ensurePieGaugeMapping(mapping, chartType);
    return (
      <PieGaugeMappingForm
        availableFields={availableFields}
        mapping={pie}
        onChange={onChange}
      />
    );
  }

  const barLine = (
    mapping.chartType === 'bar' || mapping.chartType === 'line'
  ) && mapping.chartType === (chartType === 'line' ? 'line' : 'bar')
    ? mapping
    : ensureBarLineMapping(mapping, chartType === 'line' ? 'line' : 'bar');
  return (
    <BarLineMappingForm
      availableFields={availableFields}
      mapping={barLine}
      onChange={onChange}
      dataSourceOptions={dataSourceOptions}
      allowComparisonSeries={allowComparisonSeries}
    />
  );
};
