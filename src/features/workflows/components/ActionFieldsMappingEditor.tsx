import React, { useEffect, useState } from 'react';
import { Lock, Plus, Trash2 } from 'lucide-react';
import { cn } from '../../../lib/utils';
import { ICON_ACTION_BUTTON_MD_CLASS, ICON_ACTION_DELETE_CLASS } from '../../../shared/ui/surfaceClasses';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import type { TranslationFn } from '../../../core/culture/TranslationRuntime';
import { AppButton, UiCheckbox, UiInput, UiSelect } from '../../../shared/ui';
import { ExpressionField } from './ExpressionField';
import { MappingFieldsEditor } from './MappingFieldsEditor';
import { workflowsApi } from '../api/workflowsApi';
import { actionFieldDescription, actionFieldLabel } from '../lib/actionCatalogText';
import type { ActionJsonSchema, ActionJsonSchemaProperty, CanonicalExpression, CanonicalMapping, CanonicalMappingValue, DynamicOption, WorkflowDataSourceOption, WorkflowEdgeApiOption, WorkflowRecordFieldDescriptor, WorkflowSecretReference } from '../types';
import {
  BORDER_SUBTLE_CLASS,
  TEXT_DEFAULT_CLASS,
  TEXT_SECONDARY_CLASS,
  TEXT_MUTED_CLASS,
} from '../../../shared/ui/neutralTones';

/** p-99/WFT-2 — generic live dropdown for any field declaring `format: 'dynamic-options'`, fetched
 * once per mount from the Action-agnostic `/api/workflows/dynamic-options/:source` endpoint. Falls
 * back to a quiet inline note (never blocks the underlying `ExpressionField`) on a missing/failed
 * resolver, so an author can still type/reference a value by hand either way. */
const DynamicOptionsSelect: React.FC<{
  source: string;
  value: string;
  onPick: (value: string) => void;
}> = ({ source, value, onPick }) => {
  const t = useOptionalCultureT();
  const [options, setOptions] = useState<DynamicOption[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setOptions(null);
    setFailed(false);
    workflowsApi.getDynamicOptions(source)
      .then((result) => { if (!cancelled) setOptions(result.options); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [source]);

  if (failed) return <p role="alert" className="text-xs font-normal text-amber-700">{t('workflows.form.optionsFailed')}</p>;
  if (!options) return <p className={`text-xs font-normal ${TEXT_MUTED_CLASS}`}>{t('workflows.form.optionsLoading')}</p>;
  if (options.length === 0) return null;

  return (
    <UiSelect
      size="sm"
      ariaLabel={t('workflows.form.optionsAria')}
      value={value}
      onChange={(e) => { if (e.target.value) onPick(e.target.value); }}
    >
      <option value="">{t('workflows.form.pickValue')}</option>
      {options.map((opt) => (
        <option key={opt.value} value={opt.value}>{opt.label}</option>
      ))}
    </UiSelect>
  );
};

/** p-99/WFT-5 — per-column editor for a `format: 'dynamic-record-fields'` field (`data.record-create`/
 * `-update`/`-upsert`'s `fields` input): fetches the writable column list of the EdgeModel behind the
 * sibling `apiKey` config value, and renders one `ExpressionField` per column. Stores the result as a
 * nested `{type:'OBJECT', fields:{...}}` `CanonicalMappingValue` — an already-supported, already-
 * validated recursive shape (see `awm/types.ts`'s `CanonicalMappingValue`), not a new engine primitive. */
const DynamicRecordFieldsEditor: React.FC<{
  apiKey: string | undefined;
  definitionId: number;
  value: CanonicalMappingValue | undefined;
  onChange: (value: CanonicalMappingValue) => void;
  context: { consumerNodeKey: string | null; isWaitEventContext: boolean; isWorkItemOutputContext: boolean; isOutputAssignmentContext: boolean; isForEachItemContext: boolean };
  getOutputFieldNames?: (nodeKey: string) => string[];
  getOutputFieldPaths?: (nodeKey: string) => string[][];
}> = ({ apiKey, definitionId, value, onChange, context, getOutputFieldNames, getOutputFieldPaths }) => {
  const t = useOptionalCultureT();
  const [fieldsList, setFieldsList] = useState<WorkflowRecordFieldDescriptor[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setFieldsList(null);
    setFailed(false);
    if (!apiKey) return;
    workflowsApi.getRecordFieldsForEdgeApiKey(apiKey)
      .then((result) => { if (!cancelled) setFieldsList(result.fields); })
      .catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [apiKey]);

  if (!apiKey) return <p className="text-xs font-normal text-amber-600">{t('workflows.form.pickApiFirst')}</p>;
  if (failed) return <p role="alert" className="text-xs font-normal text-amber-700">{t('workflows.form.columnsFailed')}</p>;
  if (!fieldsList) return <p className={`text-xs font-normal ${TEXT_MUTED_CLASS}`}>{t('workflows.form.columnsLoading')}</p>;
  if (fieldsList.length === 0) return <p className={`text-xs font-normal ${TEXT_MUTED_CLASS}`}>{t('workflows.form.noColumns')}</p>;

  const columnValues = value?.type === 'OBJECT' ? value.fields : {};

  const setColumn = (columnField: string, expression: CanonicalExpression) => {
    onChange({ type: 'OBJECT', fields: { ...columnValues, [columnField]: { type: 'EXPRESSION', expression } } });
  };

  return (
    <div className={`flex flex-col gap-1.5 rounded border p-1.5 ${BORDER_SUBTLE_CLASS}`}>
      {fieldsList.map((col) => {
        const currentValue = columnValues[col.field];
        const currentExpression = currentValue?.type === 'EXPRESSION' ? currentValue.expression : undefined;
        return (
          <ExpressionField
            key={col.field}
            label={`${col.name}${col.allowNull ? '' : ' *'}`}
            definitionId={definitionId}
            value={currentExpression}
            onChange={(expression) => setColumn(col.field, expression)}
            context={context}
            placeholder={col.dataType}
            getOutputFieldNames={getOutputFieldNames}
            getOutputFieldPaths={getOutputFieldPaths}
          />
        );
      })}
    </div>
  );
};

const humanizeFieldName = (name: string): string =>
  name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/^./, (c) => c.toUpperCase());

const fieldHint = (prop: ActionJsonSchemaProperty, description: string | undefined, t: TranslationFn): string | undefined => {
  const parts: string[] = [];
  if (description) parts.push(description);
  if (prop.enum && prop.enum.length > 0) parts.push(interpolateOperationsTemplate(t('workflows.form.oneOf'), { values: prop.enum.join(', ') }));
  if (prop.default !== undefined) parts.push(interpolateOperationsTemplate(t('workflows.form.default'), { value: JSON.stringify(prop.default) }));
  return parts.length > 0 ? parts.join(' · ') : undefined;
};

const isLiteralOf = (expression: CanonicalExpression | undefined, value: unknown): boolean =>
  !!expression && expression.op === 'LITERAL' && (expression as { value: unknown }).value === value;

/**
 * Schema-driven counterpart to `MappingFieldsEditor` — instead of a blind key/value editor where an
 * author has to already know an Action's field names, this renders one labeled, described field per
 * `configSchema`/`inputSchema` property (see `resolveInlineActionSchema`), with a required marker and
 * a one-click literal picker for `enum`/`boolean` properties. The underlying stored shape is still
 * exactly `CanonicalMapping` — indistinguishable from one hand-written in the raw-JSON editor.
 *
 * Falls back to the original free-form `MappingFieldsEditor` whenever the Action has no resolvable
 * inline schema (undeclared/PLATFORM/PACKAGE Actions, or a `REF` schema this client can't resolve),
 * so nothing regresses for Actions this editor doesn't yet have field metadata for.
 */
export const ActionFieldsMappingEditor: React.FC<{
  label: string;
  /** The Action these fields belong to; its translated field texts win over the texts in the schema. */
  actionKey?: string;
  definitionId: number;
  schema: ActionJsonSchema | null;
  mapping: CanonicalMapping;
  onChange: (mapping: CanonicalMapping) => void;
  context: { consumerNodeKey: string | null; isWaitEventContext: boolean; isWorkItemOutputContext: boolean; isOutputAssignmentContext: boolean; isForEachItemContext: boolean };
  /** Top-level field names this Action declares under `secretReferenceFields` (doc 04 section 7) —
   * see `secretFieldNamesForRoot`. Marked fields get a lock icon and an honest reminder that the
   * platform has no credential vault yet: the value must be the NAME of a server environment
   * variable, never the secret itself (publish-time validation already rejects a hardcoded literal
   * here; this is a proactive explanation instead of a later, more cryptic validation error). */
  secretFieldNames?: Set<string>;
  /** See `ReferencePickerInput`'s prop of the same name — threaded through unchanged. */
  getOutputFieldNames?: (nodeKey: string) => string[];
  getOutputFieldPaths?: (nodeKey: string) => string[][];
  /** The registered `WorkflowSecretReference` list (name+label only — never a value), offered as a
   * one-click quick-pick on secret-marked fields so an author doesn't have to remember/retype the
   * exact environment variable name. Purely a convenience over free typing — the field stays a full
   * `ExpressionField` either way. */
  secretReferences?: WorkflowSecretReference[];
  /** The platform's configured Data Sources — offered as a quick-pick `<select>` on any field whose
   * schema declares `format: 'data-source-id'` (e.g. `data.db-query`'s `dataSourceId`), since a
   * platform can have more than one Data Source and an author should not have to memorize its raw id. */
  dataSources?: WorkflowDataSourceOption[];
  /** Published Data APIs — offered as a quick-pick on `format: 'edge-api-key'` fields. */
  edgeApis?: WorkflowEdgeApiOption[];
  /** p-99/WFT-5 — literal values already chosen elsewhere on this same node (typically the sibling
   * *config* mapping's fields), keyed by field name, so a `format: 'dynamic-record-fields'` field in
   * one mapping (e.g. `input.fields`) can resolve its `dynamicRecordFieldsSource` (e.g. `'apiKey'`)
   * against a value literally set in the *other* mapping. See `extractLiteralConfigValues`. */
  siblingConfigValues?: Record<string, string>;
}> = ({ label, actionKey, definitionId, schema, mapping, onChange, context, secretFieldNames, getOutputFieldNames, getOutputFieldPaths, secretReferences, dataSources, edgeApis, siblingConfigValues }) => {
  const t = useOptionalCultureT();
  const [newFieldName, setNewFieldName] = useState('');

  if (!schema) {
    return <MappingFieldsEditor label={label} definitionId={definitionId} mapping={mapping} onChange={onChange} context={context} getOutputFieldNames={getOutputFieldNames} getOutputFieldPaths={getOutputFieldPaths} />;
  }

  const declaredNames = Object.keys(schema.properties ?? {});
  const requiredNames = new Set(schema.required ?? []);
  const fields = mapping.fields ?? {};
  const extraNames = Object.keys(fields).filter((name) => !declaredNames.includes(name));

  const setFieldValue = (fieldName: string, value: CanonicalMappingValue) => {
    onChange({ type: 'OBJECT', fields: { ...fields, [fieldName]: value } });
  };

  const setFieldExpression = (fieldName: string, expression: CanonicalExpression) => {
    setFieldValue(fieldName, { type: 'EXPRESSION', expression });
  };

  const removeField = (fieldName: string) => {
    const next = { ...fields };
    delete next[fieldName];
    onChange({ type: 'OBJECT', fields: next });
  };

  const addExtraField = () => {
    const name = newFieldName.trim();
    if (!name || name in fields) return;
    setFieldExpression(name, { op: 'LITERAL', value: '' });
    setNewFieldName('');
  };

  return (
    <div className="flex flex-col gap-2">
      <span className={`text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>{label}</span>
      {declaredNames.map((fieldName) => {
        const prop = schema.properties?.[fieldName] ?? {};
        const required = requiredNames.has(fieldName);
        const isSecret = secretFieldNames?.has(fieldName) ?? false;
        const fieldLabel = `${actionFieldLabel(t, actionKey, fieldName, prop.title ?? humanizeFieldName(fieldName))}${required ? ' *' : ''}`;
        const hint = fieldHint(prop, actionFieldDescription(t, actionKey, fieldName, prop.description), t);
        const currentValue = fields[fieldName];
        const currentExpression = currentValue?.type === 'EXPRESSION' ? currentValue.expression : undefined;
        return (
          <div key={fieldName} className={`flex flex-col gap-1 rounded border p-1.5 ${BORDER_SUBTLE_CLASS}`}>
            {isSecret ? (
              <div className="flex items-center gap-1 text-xs font-semibold text-amber-700">
                <Lock className="h-3 w-3 shrink-0" />
                {t('workflows.form.secretHint')}
              </div>
            ) : null}
            {isSecret && secretReferences && secretReferences.length > 0 ? (
              <UiSelect
                size="sm"
                ariaLabel={t('workflows.form.secretAria')}
                placeholder={t('workflows.form.secretPick')}
                value=""
                onChange={(e) => {
                  if (e.target.value) setFieldExpression(fieldName, { op: 'LITERAL', value: e.target.value });
                }}
              >
                {secretReferences.map((ref) => (
                  <option key={ref.id} value={ref.name}>
                    {ref.label} ({ref.name})
                  </option>
                ))}
              </UiSelect>
            ) : null}
            {prop.format === 'data-source-id' ? (
              dataSources && dataSources.length > 0 ? (
                <UiSelect
                  size="sm"
                  ariaLabel={t('workflows.form.dataSource')}
                  placeholder={t('workflows.form.dataSourcePick')}
                  value={currentExpression?.op === 'LITERAL' && typeof (currentExpression as { value: unknown }).value === 'string' ? (currentExpression as { value: string }).value : ''}
                  onChange={(e) => {
                    if (e.target.value) setFieldExpression(fieldName, { op: 'LITERAL', value: e.target.value });
                  }}
                >
                  {dataSources.map((ds) => (
                    <option key={ds.id} value={ds.id}>
                      {ds.name} ({ds.type})
                    </option>
                  ))}
                </UiSelect>
              ) : (
                <p className="text-xs font-normal text-amber-600">{t('workflows.form.dataSourceNone')}</p>
              )
            ) : null}
            {prop.format === 'edge-api-key' ? (
              edgeApis && edgeApis.length > 0 ? (
                <UiSelect
                  size="sm"
                  ariaLabel={t('workflows.form.dataApi')}
                  placeholder={t('workflows.form.dataApiPick')}
                  value={currentExpression?.op === 'LITERAL' && typeof (currentExpression as { value: unknown }).value === 'string' ? (currentExpression as { value: string }).value : ''}
                  onChange={(e) => {
                    if (e.target.value) setFieldExpression(fieldName, { op: 'LITERAL', value: e.target.value });
                  }}
                >
                  {edgeApis.map((api) => (
                    <option key={api.key} value={api.key}>
                      {api.label} ({api.key})
                    </option>
                  ))}
                </UiSelect>
              ) : (
                <p className="text-xs font-normal text-amber-600">{t('workflows.form.dataApiNone')}</p>
              )
            ) : null}
            {prop.format === 'dynamic-options' && prop.dynamicOptionsSource ? (
              <DynamicOptionsSelect
                source={prop.dynamicOptionsSource}
                value={currentExpression?.op === 'LITERAL' && typeof (currentExpression as { value: unknown }).value === 'string' ? (currentExpression as { value: string }).value : ''}
                onPick={(picked) => setFieldExpression(fieldName, { op: 'LITERAL', value: picked })}
              />
            ) : null}
            {prop.format === 'dynamic-record-fields' && prop.dynamicRecordFieldsSource ? (
              <div className="flex flex-col gap-1">
                <span className={`text-xs font-semibold ${TEXT_SECONDARY_CLASS}`}>{fieldLabel}</span>
                {currentValue?.type === 'EXPRESSION' ? (
                  <>
                    <ExpressionField
                      label={fieldLabel}
                      definitionId={definitionId}
                      value={currentExpression}
                      onChange={(expression) => setFieldExpression(fieldName, expression)}
                      context={context}
                      placeholder={hint}
                      getOutputFieldNames={getOutputFieldNames} getOutputFieldPaths={getOutputFieldPaths}
                    />
                    <button type="button" onClick={() => setFieldValue(fieldName, { type: 'OBJECT', fields: {} })} className="self-start text-xs text-primary-700 underline">
                      {t('workflows.form.perColumn')}
                    </button>
                  </>
                ) : (
                  <>
                    <DynamicRecordFieldsEditor
                      apiKey={siblingConfigValues?.[prop.dynamicRecordFieldsSource]}
                      definitionId={definitionId}
                      value={currentValue}
                      onChange={(next) => setFieldValue(fieldName, next)}
                      context={context}
                      getOutputFieldNames={getOutputFieldNames} getOutputFieldPaths={getOutputFieldPaths}
                    />
                    <button type="button" onClick={() => setFieldExpression(fieldName, { op: 'LITERAL', value: {} })} className="self-start text-xs text-primary-700 underline">
                      {t('workflows.form.rawExpression')}
                    </button>
                  </>
                )}
              </div>
            ) : (
              <ExpressionField
                label={fieldLabel}
                definitionId={definitionId}
                value={currentExpression}
                onChange={(expression) => setFieldExpression(fieldName, expression)}
                context={context}
                placeholder={hint}
                getOutputFieldNames={getOutputFieldNames} getOutputFieldPaths={getOutputFieldPaths}
              />
            )}
            {prop.enum && prop.enum.length > 0 ? (
              <div className="flex flex-wrap gap-1">
                {prop.enum.map((option) => (
                  <button
                    key={String(option)}
                    type="button"
                    onClick={() => setFieldExpression(fieldName, { op: 'LITERAL', value: option })}
                    className={`rounded border px-1.5 py-0.5 text-[10px] ${
                      isLiteralOf(currentExpression, option)
                        ? 'border-primary-500 bg-primary-50 text-primary-700'
                        : 'border-slate-200 text-slate-600 hover:border-primary-400 hover:text-primary-700'
                    }`}
                  >
                    {String(option)}
                  </button>
                ))}
              </div>
            ) : null}
            {prop.type === 'boolean' ? (
              <label className={`flex items-center gap-1.5 text-xs ${TEXT_SECONDARY_CLASS}`}>
                <UiCheckbox
                  size="sm"
                  checked={isLiteralOf(currentExpression, true)}
                  onChange={(e) => setFieldExpression(fieldName, { op: 'LITERAL', value: e.target.checked })}
                />
                {t('workflows.form.quickBool')}
              </label>
            ) : null}
          </div>
        );
      })}

      {extraNames.length > 0 ? (
        <div className={`flex flex-col gap-1.5 border-t pt-1.5 ${BORDER_SUBTLE_CLASS}`}>
          <span className={`text-xs font-semibold ${TEXT_MUTED_CLASS}`}>{t('workflows.form.extraFields')}</span>
          {extraNames.map((fieldName) => {
            const currentValue = fields[fieldName];
            const currentExpression = currentValue?.type === 'EXPRESSION' ? currentValue.expression : undefined;
            return (
            <div key={fieldName} className={`flex items-end gap-1.5 rounded border p-1.5 ${BORDER_SUBTLE_CLASS}`}>
              <div className="flex-1">
                <ExpressionField label={fieldName} definitionId={definitionId} value={currentExpression} onChange={(expression) => setFieldExpression(fieldName, expression)} context={context} getOutputFieldNames={getOutputFieldNames} getOutputFieldPaths={getOutputFieldPaths} />
              </div>
              <button
                type="button"
                className={cn(ICON_ACTION_BUTTON_MD_CLASS, ICON_ACTION_DELETE_CLASS)}
                onClick={() => removeField(fieldName)}
                title={t('workflows.form.removeField')}
                aria-label={t('workflows.form.removeField')}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden />
              </button>
            </div>
            );
          })}
        </div>
      ) : null}

      <div className="flex gap-1.5">
        <UiInput
          size="sm"
          aiAssist={false}
          value={newFieldName}
          onChange={(e) => setNewFieldName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addExtraField(); } }}
          placeholder={t('workflows.form.extraFieldName')}
          className="flex-1 text-xs"
        />
        <AppButton type="button" intent="secondary" size="sm" onClick={addExtraField} disabled={!newFieldName.trim()}>
          <Plus className="h-3.5 w-3.5" aria-hidden />
          {t('workflows.form.add')}
        </AppButton>
      </div>
    </div>
  );
};
