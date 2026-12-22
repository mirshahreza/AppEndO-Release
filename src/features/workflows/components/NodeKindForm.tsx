import React from 'react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import { UiInput, UiSegmentedControl, UiSelect, UiCheckbox } from '../../../shared/ui';
import { ExpressionField } from './ExpressionField';
import { MappingFieldsEditor } from './MappingFieldsEditor';
import { EscalationPolicyEditor, type EscalationPolicy } from './EscalationPolicyEditor';
import { ActionFieldsMappingEditor } from './ActionFieldsMappingEditor';
import { ActionKeyCombobox } from './ActionKeyCombobox';
import { MonacoEditorPanel, setupEdgeCodeEditorOnMount } from '../../../shared/ui/MonacoEditorPanel';
import { HttpRequestActionForm } from './HttpRequestActionForm';
import { InternalApiCallActionForm } from './InternalApiCallActionForm';
import { INTERNAL_API_CALL_ACTION_KEY, type ActionCatalogEntry } from './actionCatalogUtils';
import { resolveInlineActionSchema, secretFieldNamesForRoot } from '../types';
import type { CanonicalMapping, WorkflowDataSourceOption, WorkflowEdgeApiOption, WorkflowModel, WorkflowNode, WorkflowSecretReference } from '../types';
import {
  BORDER_SUBTLE_CLASS,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
} from '../../../shared/ui/neutralTones';

const INLINE_CODE_STARTER = [
  '// Runs server-side, right here — no separate Server Function to create or call.',
  '// req.body   = this node\'s evaluated Input mapping',
  '// req.query  = this node\'s evaluated Config mapping',
  '// Call res.json(...) with this node\'s output.',
  'res.json({ ok: true });',
].join('\n');

const defaultInlineCodeActionRef = () => ({ type: 'INLINE_CODE' as const, code: INLINE_CODE_STARTER, language: 'ts' as const });
const defaultRegistryActionRef = () => ({ type: 'EXACT_PROVIDER' as const, action: { actionKey: 'text.template', actionVersion: '1' }, providerId: 'core', providerVersion: '1' });

type Ctx = { consumerNodeKey: string | null; isWaitEventContext: boolean; isWorkItemOutputContext: boolean; isOutputAssignmentContext: boolean; isForEachItemContext: boolean };

const asMapping = (value: unknown): CanonicalMapping => (value && typeof value === 'object' ? (value as CanonicalMapping) : { type: 'OBJECT', fields: {} });

/** p-99/WFT-5 — the config mapping's own literal (non-expression) field values, by name, so the
 * *input* mapping's `ActionFieldsMappingEditor` can resolve a `format: 'dynamic-record-fields'`
 * field's `dynamicRecordFieldsSource` (e.g. `'apiKey'`) against a value literally set in config —
 * config and input are edited as two separate `ActionFieldsMappingEditor` instances, so this is the
 * only channel between them. A reference/expression value (not a literal) simply resolves to nothing
 * here — the dynamic fields editor then asks the author to pick the Data API above first. */
const extractLiteralConfigValues = (mapping: CanonicalMapping): Record<string, string> => {
  const result: Record<string, string> = {};
  for (const [name, field] of Object.entries(mapping.fields ?? {})) {
    if (field.type === 'EXPRESSION' && field.expression.op === 'LITERAL' && typeof (field.expression as { value: unknown }).value === 'string') {
      result[name] = (field.expression as { value: string }).value;
    }
  }
  return result;
};

/** Bespoke field-level forms for 10 of the 11 node kinds — every kind that carries at least one
 * author-facing field. PARALLEL_SPLIT alone stays on the raw-JSON editor: `{kind, key}` is its
 * entire shape, so there is nothing a form could usefully expose. WAIT_EVENT's `correlation`/
 * `timeout.afterMs` and SUBFLOW's `input` route through `ExpressionField`/`MappingFieldsEditor`
 * exactly like every other kind, so the "@" reference picker is now live on every expression field
 * in the Designer, not just the original 7 kinds.
 */
export const NodeKindForm: React.FC<{
  node: WorkflowNode;
  model: WorkflowModel;
  definitionId: number;
  actionCatalog: ActionCatalogEntry[];
  onChange: (next: WorkflowNode) => void;
  /** See `ReferencePickerInput`'s prop of the same name — threaded through unchanged. */
  getOutputFieldNames?: (nodeKey: string) => string[];
  getOutputFieldPaths?: (nodeKey: string) => string[][];
  /** The registered `WorkflowSecretReference` list — threaded into `ActionFieldsMappingEditor`'s
   * secret-marked fields as one-click name suggestions. */
  secretReferences?: WorkflowSecretReference[];
  /** The platform's configured Data Sources — threaded into `ActionFieldsMappingEditor`'s
   * `format: 'data-source-id'` fields as a quick-pick. */
  dataSources?: WorkflowDataSourceOption[];
  /** Published Data APIs — threaded into `format: 'edge-api-key'` fields as a quick-pick. */
  edgeApis?: WorkflowEdgeApiOption[];
}> = ({ node, model, definitionId, actionCatalog, onChange, getOutputFieldNames, getOutputFieldPaths, secretReferences, dataSources, edgeApis }) => {
  const t = useOptionalCultureT();
  const ctx: Ctx = { consumerNodeKey: node.key, isWaitEventContext: node.kind === 'WAIT_EVENT', isWorkItemOutputContext: false, isOutputAssignmentContext: false, isForEachItemContext: false };
  const forEachItemCtx: Ctx = { ...ctx, isForEachItemContext: true };
  const set = (patch: Record<string, unknown>) => onChange({ ...node, ...patch });

  switch (node.kind) {
    case 'ACTION': {
      const rawActionRef = (node.actionRef ?? {}) as { type?: string; action?: { actionKey?: string; actionVersion?: string }; code?: string; language?: 'ts' | 'js' };
      const isInlineCode = rawActionRef.type === 'INLINE_CODE';
      const actionRef = rawActionRef;
      const selectedAction = actionCatalog.find((a) => a.key === actionRef.action?.actionKey);
      const resolvedInputSchema = isInlineCode ? null : resolveInlineActionSchema(selectedAction?.inputSchema);
      const resolvedConfigSchema = isInlineCode ? null : resolveInlineActionSchema(selectedAction?.configSchema);
      const secretInputFieldNames = secretFieldNamesForRoot(selectedAction?.secretReferenceFields, 'input');
      const secretConfigFieldNames = secretFieldNamesForRoot(selectedAction?.secretReferenceFields, 'config');
      return (
        <div className="flex flex-col gap-3">
          <UiSegmentedControl
            ariaLabel={t('workflows.form.actionKind')}
            width="equal"
            selectedKey={isInlineCode ? 'code' : 'registry'}
            items={[
              { id: 'registry', label: t('workflows.form.registryAction') },
              { id: 'code', label: t('workflows.form.inlineCode') },
            ]}
            onSelectionChange={(key) => {
              // Picking the current kind again must not reset what is already filled in.
              if ((key === 'code') === isInlineCode) return;
              if (key === 'code') set({ actionRef: defaultInlineCodeActionRef(), retryPolicy: { ...(node.retryPolicy as object), maxAttempts: 1 } });
              else set({ actionRef: defaultRegistryActionRef() });
            }}
          />

          {isInlineCode ? (
            <>
              <p className={`text-xs font-normal ${TEXT_MUTED_CLASS}`}>
                {interpolateOperationsTemplate(t('workflows.form.inlineHint'), { body: '\u2068req.body\u2069', query: '\u2068req.query\u2069', result: '\u2068res.json(...)\u2069' })}
              </p>
              <div className="h-64 overflow-hidden rounded border border-slate-300">
                <MonacoEditorPanel
                  documentKey={node.key}
                  defaultLanguage="typescript"
                  language={actionRef.language === 'js' ? 'javascript' : 'typescript'}
                  value={actionRef.code ?? ''}
                  onMount={(editor, monaco) => setupEdgeCodeEditorOnMount(editor, monaco)}
                  onChange={(value) => set({ actionRef: { ...rawActionRef, code: value ?? '' } })}
                  options={{
                    fontSize: 12,
                    fontFamily: '"JetBrains Mono", "Fira Code", monospace',
                    minimap: { enabled: false },
                    lineNumbers: 'on',
                    scrollBeyondLastLine: false,
                    automaticLayout: true,
                    tabSize: 2,
                    padding: { top: 12, bottom: 12 },
                    wordWrap: 'on',
                  }}
                />
              </div>
            </>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <label className={`flex flex-col gap-1 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
                {t('workflows.form.actionKey')}
                <ActionKeyCombobox
                  value={actionRef.action?.actionKey ?? ''}
                  actionCatalog={actionCatalog}
                  onChange={(actionKey) => set({ actionRef: { ...node.actionRef as object, action: { ...actionRef.action, actionKey } } })}
                />
              </label>
              <label className={`flex flex-col gap-1 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
                {t('workflows.form.version')}
                <UiInput
                  size="sm"
                  aiAssist={false}
                  autoDir={false}
                  className="text-xs font-normal"
                  value={actionRef.action?.actionVersion ?? ''}
                  onChange={(e) => set({ actionRef: { ...node.actionRef as object, action: { ...actionRef.action, actionVersion: e.target.value } } })}
                  placeholder="1"
                />
              </label>
            </div>
          )}
          {!isInlineCode && selectedAction?.key === 'integration.http-request' ? (
            <HttpRequestActionForm
              definitionId={definitionId}
              input={asMapping(node.input)}
              config={asMapping(node.config)}
              onChangeInput={(m) => set({ input: m })}
              onChangeConfig={(m) => set({ config: m })}
              context={ctx}
              getOutputFieldNames={getOutputFieldNames} getOutputFieldPaths={getOutputFieldPaths}
              secretReferences={secretReferences}
            />
          ) : !isInlineCode && actionRef.action?.actionKey === INTERNAL_API_CALL_ACTION_KEY ? (
            <InternalApiCallActionForm
              definitionId={definitionId}
              input={asMapping(node.input)}
              onChangeInput={(m) => set({ input: m })}
              context={ctx}
              getOutputFieldNames={getOutputFieldNames}
              getOutputFieldPaths={getOutputFieldPaths}
            />
          ) : (
            <>
              <ActionFieldsMappingEditor actionKey={actionRef.action?.actionKey} label={t('workflows.form.inputMapping')} definitionId={definitionId} schema={resolvedInputSchema} mapping={asMapping(node.input)} onChange={(m) => set({ input: m })} context={ctx} secretFieldNames={secretInputFieldNames} getOutputFieldNames={getOutputFieldNames} getOutputFieldPaths={getOutputFieldPaths} secretReferences={secretReferences} dataSources={dataSources} edgeApis={edgeApis} siblingConfigValues={extractLiteralConfigValues(asMapping(node.config))} />
              <ActionFieldsMappingEditor actionKey={actionRef.action?.actionKey} label={t('workflows.form.configMapping')} definitionId={definitionId} schema={resolvedConfigSchema} mapping={asMapping(node.config)} onChange={(m) => set({ config: m })} context={ctx} secretFieldNames={secretConfigFieldNames} getOutputFieldNames={getOutputFieldNames} getOutputFieldPaths={getOutputFieldPaths} secretReferences={secretReferences} dataSources={dataSources} edgeApis={edgeApis} />
            </>
          )}
          <label className={`flex flex-col gap-1 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
            {t('workflows.form.maxAttempts')}
            <UiInput
              type="number"
              size="sm"
              aiAssist={false}
              min={1}
              max={isInlineCode ? 1 : undefined}
              disabled={isInlineCode}
              className="w-24 text-xs font-normal"
              value={isInlineCode ? 1 : ((node.retryPolicy as { maxAttempts?: number } | undefined)?.maxAttempts ?? 1)}
              onChange={(e) => set({ retryPolicy: { ...(node.retryPolicy as object), maxAttempts: Number(e.target.value) } })}
              ariaLabel={t('workflows.form.maxAttempts')}
            />
            {isInlineCode ? <p className={`text-xs font-normal ${TEXT_MUTED_CLASS}`}>{t('workflows.form.inlineNoRetry')}</p> : null}
          </label>
          {(() => {
            const compensation = node.compensation as { actionRef?: { action?: { actionKey?: string; actionVersion?: string } }; config?: unknown; input?: unknown } | undefined;
            const compRef = (compensation?.actionRef ?? {}) as { action?: { actionKey?: string; actionVersion?: string } };
            return (
              <div className="flex flex-col gap-2 rounded border border-dashed border-slate-300 p-2">
                <label className={`flex items-center gap-2 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
                  <UiCheckbox
                    size="sm"
                    checked={!!node.compensation}
                    onChange={(e) =>
                      set({
                        compensation: e.target.checked
                          ? { actionRef: { type: 'EXACT_PROVIDER', action: { actionKey: '', actionVersion: '1' }, providerId: 'core', providerVersion: '1' }, config: { type: 'OBJECT', fields: {} }, input: { type: 'OBJECT', fields: {} } }
                          : undefined,
                      })
                    }
                  />
                  {t('workflows.form.compensate')}
                </label>
                {node.compensation ? (
                  <>
                    <p className={`text-xs font-normal ${TEXT_MUTED_CLASS}`}>{t('workflows.form.compensateHint')}</p>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <label className={`flex flex-col gap-1 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
                        {t('workflows.form.compensateAction')}
                        <ActionKeyCombobox
                          value={compRef.action?.actionKey ?? ''}
                          actionCatalog={actionCatalog}
                          onChange={(actionKey) => set({ compensation: { ...compensation, actionRef: { ...compRef, action: { ...compRef.action, actionKey } } } })}
                        />
                      </label>
                      <label className={`flex flex-col gap-1 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
                        {t('workflows.form.version')}
                        <UiInput
                          size="sm"
                          aiAssist={false}
                          autoDir={false}
                          className="text-xs font-normal"
                          value={compRef.action?.actionVersion ?? ''}
                          onChange={(e) => set({ compensation: { ...compensation, actionRef: { ...compRef, action: { ...compRef.action, actionVersion: e.target.value } } } })}
                          placeholder="1"
                        />
                      </label>
                    </div>
                    <MappingFieldsEditor label={t('workflows.form.compensateInput')} definitionId={definitionId} mapping={asMapping(compensation?.input)} onChange={(m) => set({ compensation: { ...compensation, input: m } })} context={ctx} getOutputFieldNames={getOutputFieldNames} getOutputFieldPaths={getOutputFieldPaths} />
                    <MappingFieldsEditor label={t('workflows.form.compensateConfig')} definitionId={definitionId} mapping={asMapping(compensation?.config)} onChange={(m) => set({ compensation: { ...compensation, config: m } })} context={ctx} getOutputFieldNames={getOutputFieldNames} getOutputFieldPaths={getOutputFieldPaths} />
                  </>
                ) : null}
              </div>
            );
          })()}
        </div>
      );
    }

    case 'FOR_EACH': {
      const actionRef = (node.actionRef ?? {}) as { action?: { actionKey?: string; actionVersion?: string } };
      const selectedAction = actionCatalog.find((a) => a.key === actionRef.action?.actionKey);
      const resolvedInputSchema = resolveInlineActionSchema(selectedAction?.inputSchema);
      const resolvedConfigSchema = resolveInlineActionSchema(selectedAction?.configSchema);
      const secretInputFieldNames = secretFieldNamesForRoot(selectedAction?.secretReferenceFields, 'input');
      const secretConfigFieldNames = secretFieldNamesForRoot(selectedAction?.secretReferenceFields, 'config');
      const joinMode = (node.joinMode as string) ?? 'ALL';
      return (
        <div className="flex flex-col gap-3">
          <ExpressionField
            label={t('workflows.form.items')}
            definitionId={definitionId}
            value={node.items as never}
            onChange={(expression) => set({ items: expression })}
            context={ctx}
            placeholder={t('workflows.form.itemsHint')}
            getOutputFieldNames={getOutputFieldNames} getOutputFieldPaths={getOutputFieldPaths}
          />
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className={`flex flex-col gap-1 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
              {t('workflows.form.actionPerItem')}
              <ActionKeyCombobox
                value={actionRef.action?.actionKey ?? ''}
                actionCatalog={actionCatalog}
                onChange={(actionKey) => set({ actionRef: { ...node.actionRef as object, action: { ...actionRef.action, actionKey } } })}
              />
            </label>
            <label className={`flex flex-col gap-1 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
              {t('workflows.form.version')}
              <UiInput
                size="sm"
                aiAssist={false}
                autoDir={false}
                className="text-xs font-normal"
                value={actionRef.action?.actionVersion ?? ''}
                onChange={(e) => set({ actionRef: { ...node.actionRef as object, action: { ...actionRef.action, actionVersion: e.target.value } } })}
                placeholder="1"
              />
            </label>
          </div>
          <p className={`text-xs font-normal ${TEXT_MUTED_CLASS}`}>{t('workflows.form.itemHint')}</p>
          <ActionFieldsMappingEditor actionKey={actionRef.action?.actionKey} label={t('workflows.form.inputPerItem')} definitionId={definitionId} schema={resolvedInputSchema} mapping={asMapping(node.input)} onChange={(m) => set({ input: m })} context={forEachItemCtx} secretFieldNames={secretInputFieldNames} getOutputFieldNames={getOutputFieldNames} getOutputFieldPaths={getOutputFieldPaths} secretReferences={secretReferences} dataSources={dataSources} edgeApis={edgeApis} siblingConfigValues={extractLiteralConfigValues(asMapping(node.config))} />
          <ActionFieldsMappingEditor actionKey={actionRef.action?.actionKey} label={t('workflows.form.configShared')} definitionId={definitionId} schema={resolvedConfigSchema} mapping={asMapping(node.config)} onChange={(m) => set({ config: m })} context={ctx} secretFieldNames={secretConfigFieldNames} getOutputFieldNames={getOutputFieldNames} getOutputFieldPaths={getOutputFieldPaths} secretReferences={secretReferences} dataSources={dataSources} edgeApis={edgeApis} />
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className={`flex flex-col gap-1 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
              {t('workflows.form.joinMode')}
              <UiSelect size="sm" className="text-xs font-normal" value={joinMode} onChange={(e) => set({ joinMode: e.target.value })}>
                <option value="ALL">{t('workflows.form.itemsAll')}</option>
                <option value="ANY">{t('workflows.form.itemsAny')}</option>
                <option value="THRESHOLD">{t('workflows.form.itemsThreshold')}</option>
              </UiSelect>
            </label>
            {joinMode === 'THRESHOLD' ? (
              <label className={`flex flex-col gap-1 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
                {t('workflows.form.threshold')}
                <UiInput type="number" size="sm" aiAssist={false} min={1} className="text-xs font-normal" value={(node.thresholdCount as number | undefined) ?? 1} onChange={(e) => set({ thresholdCount: Number(e.target.value) })} />
              </label>
            ) : (
              <label className={`flex flex-col gap-1 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
                {t('workflows.form.maxConcurrency')}
                <UiInput type="number" size="sm" aiAssist={false} min={1} className="text-xs font-normal" value={(node.maxConcurrency as number | undefined) ?? 5} onChange={(e) => set({ maxConcurrency: Number(e.target.value) })} />
              </label>
            )}
          </div>
          <label className={`flex flex-col gap-1 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
            {t('workflows.form.maxAttemptsPerItem')}
            <UiInput
              type="number"
              size="sm"
              aiAssist={false}
              min={1}
              className="w-24 text-xs font-normal"
              value={(node.retryPolicy as { maxAttempts?: number } | undefined)?.maxAttempts ?? 1}
              onChange={(e) => set({ retryPolicy: { ...(node.retryPolicy as object), maxAttempts: Number(e.target.value) } })}
            />
          </label>
        </div>
      );
    }

    case 'LOOP': {
      const actionRef = (node.actionRef ?? {}) as { action?: { actionKey?: string; actionVersion?: string } };
      const selectedAction = actionCatalog.find((a) => a.key === actionRef.action?.actionKey);
      const resolvedInputSchema = resolveInlineActionSchema(selectedAction?.inputSchema);
      const resolvedConfigSchema = resolveInlineActionSchema(selectedAction?.configSchema);
      const secretInputFieldNames = secretFieldNamesForRoot(selectedAction?.secretReferenceFields, 'input');
      const secretConfigFieldNames = secretFieldNamesForRoot(selectedAction?.secretReferenceFields, 'config');
      return (
        <div className="flex flex-col gap-3">
          <ExpressionField
            label={t('workflows.form.whileCondition')}
            definitionId={definitionId}
            value={node.condition as never}
            onChange={(expression) => set({ condition: expression })}
            context={forEachItemCtx}
            placeholder={t('workflows.form.whileHint')}
            getOutputFieldNames={getOutputFieldNames} getOutputFieldPaths={getOutputFieldPaths}
          />
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className={`flex flex-col gap-1 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
              {t('workflows.form.actionPerRound')}
              <ActionKeyCombobox
                value={actionRef.action?.actionKey ?? ''}
                actionCatalog={actionCatalog}
                onChange={(actionKey) => set({ actionRef: { ...node.actionRef as object, action: { ...actionRef.action, actionKey } } })}
              />
            </label>
            <label className={`flex flex-col gap-1 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
              {t('workflows.form.version')}
              <UiInput
                size="sm"
                aiAssist={false}
                autoDir={false}
                className="text-xs font-normal"
                value={actionRef.action?.actionVersion ?? ''}
                onChange={(e) => set({ actionRef: { ...node.actionRef as object, action: { ...actionRef.action, actionVersion: e.target.value } } })}
                placeholder="1"
              />
            </label>
          </div>
          <p className={`text-xs font-normal ${TEXT_MUTED_CLASS}`}>{t('workflows.form.roundHint')}</p>
          <ActionFieldsMappingEditor actionKey={actionRef.action?.actionKey} label={t('workflows.form.inputPerRound')} definitionId={definitionId} schema={resolvedInputSchema} mapping={asMapping(node.input)} onChange={(m) => set({ input: m })} context={forEachItemCtx} secretFieldNames={secretInputFieldNames} getOutputFieldNames={getOutputFieldNames} getOutputFieldPaths={getOutputFieldPaths} secretReferences={secretReferences} dataSources={dataSources} edgeApis={edgeApis} siblingConfigValues={extractLiteralConfigValues(asMapping(node.config))} />
          <ActionFieldsMappingEditor actionKey={actionRef.action?.actionKey} label={t('workflows.form.configShared')} definitionId={definitionId} schema={resolvedConfigSchema} mapping={asMapping(node.config)} onChange={(m) => set({ config: m })} context={ctx} secretFieldNames={secretConfigFieldNames} getOutputFieldNames={getOutputFieldNames} getOutputFieldPaths={getOutputFieldPaths} secretReferences={secretReferences} dataSources={dataSources} edgeApis={edgeApis} />
          <label className={`flex flex-col gap-1 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
            {t('workflows.form.maxRounds')}
            <UiInput
              type="number"
              size="sm"
              aiAssist={false}
              min={1}
              max={100}
              className="w-24 text-xs font-normal"
              value={(node.maxIterations as number | undefined) ?? 5}
              onChange={(e) => set({ maxIterations: Number(e.target.value) })}
            />
          </label>
        </div>
      );
    }

    case 'DECISION':
      return (
        <label className={`flex flex-col gap-1 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
          {t('workflows.form.decisionMode')}
          <UiSelect size="sm" className="text-xs font-normal" value={(node.mode as string) ?? 'EXACT_ONE'} onChange={(e) => set({ mode: e.target.value })}>
            <option value="EXACT_ONE">{t('workflows.form.exactOne')}</option>
            <option value="FIRST_MATCH">{t('workflows.form.firstMatch')}</option>
            <option value="MULTI_MATCH">{t('workflows.form.multiMatch')}</option>
          </UiSelect>
          <p className={`text-xs font-normal ${TEXT_MUTED_CLASS}`}>{t('workflows.form.decisionHint')}</p>
        </label>
      );

    case 'SWITCH':
      return (
        <ExpressionField
          label={t('workflows.form.switchValue')}
          definitionId={definitionId}
          value={node.value as never}
          onChange={(expression) => set({ value: expression })}
          context={ctx}
          placeholder={t('workflows.form.switchHint')}
          getOutputFieldNames={getOutputFieldNames} getOutputFieldPaths={getOutputFieldPaths}
        />
      );

    case 'END':
      return <MappingFieldsEditor label={t('workflows.form.outputMapping')} definitionId={definitionId} mapping={asMapping(node.output)} onChange={(m) => set({ output: m })} context={ctx} getOutputFieldNames={getOutputFieldNames} getOutputFieldPaths={getOutputFieldPaths} />;

    case 'FAIL':
      return (
        <div className="flex flex-col gap-3">
          <ExpressionField label={t('workflows.form.errorCode')} definitionId={definitionId} value={node.errorCode as never} onChange={(expression) => set({ errorCode: expression })} context={ctx} getOutputFieldNames={getOutputFieldNames} getOutputFieldPaths={getOutputFieldPaths} />
          <ExpressionField label={t('workflows.form.safeMessage')} definitionId={definitionId} value={node.safeMessage as never} onChange={(expression) => set({ safeMessage: expression })} context={ctx} getOutputFieldNames={getOutputFieldNames} getOutputFieldPaths={getOutputFieldPaths} />
        </div>
      );

    case 'DELAY': {
      const delay = (node.delay ?? { type: 'DURATION_MS', value: { op: 'LITERAL', value: 60_000 } }) as { type: string; value: unknown };
      return (
        <div className="flex flex-col gap-2">
          <label className={`flex flex-col gap-1 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
            {t('workflows.form.delayType')}
            <UiSelect size="sm" className="text-xs font-normal" value={delay.type} onChange={(e) => set({ delay: { ...delay, type: e.target.value } })}>
              <option value="DURATION_MS">{t('workflows.form.delayFor')}</option>
              <option value="UNTIL">{t('workflows.form.delayUntil')}</option>
            </UiSelect>
          </label>
          <ExpressionField
            label={delay.type === 'UNTIL' ? t('workflows.form.untilIso') : t('workflows.form.durationMs')}
            definitionId={definitionId}
            value={delay.value as never}
            onChange={(expression) => set({ delay: { ...delay, value: expression } })}
            context={ctx}
            getOutputFieldNames={getOutputFieldNames} getOutputFieldPaths={getOutputFieldPaths}
          />
        </div>
      );
    }

    case 'WORK_ITEM': {
      type WorkItemAssignment =
        | { strategy: 'ROLE'; roleId?: string }
        | { strategy: 'USER'; userId?: string }
        | { strategy: 'EXPRESSION'; expression?: unknown }
        | { strategy: 'SAME_AS_WORK_ITEM'; workItemNodeKey?: string }
        | { strategy: 'ROUND_ROBIN'; userIds?: string[] }
        | { strategy: 'SHORTEST_QUEUE'; roleId?: string };
      const assignment = (node.assignment ?? { strategy: 'ROLE', roleId: '' }) as WorkItemAssignment;
      const allowedOutcomes = (node.allowedOutcomes as string[] | undefined) ?? [];
      const summary = node.summary;
      const hasSummary = summary !== undefined;
      const effectiveSummary = summary ?? { op: 'LITERAL', value: '' };
      const dueAt = node.dueAt;
      const hasDueAt = dueAt !== undefined;
      const effectiveDueAt = dueAt ?? { op: 'LITERAL', value: '' };
      const followUpAt = node.followUpAt;
      const hasFollowUpAt = followUpAt !== undefined;
      const effectiveFollowUpAt = followUpAt ?? { op: 'LITERAL', value: '' };
      return (
        <div className="flex flex-col gap-3">
          <ExpressionField label={t('workflows.form.title')} definitionId={definitionId} value={node.title as never} onChange={(expression) => set({ title: expression })} context={ctx} getOutputFieldNames={getOutputFieldNames} getOutputFieldPaths={getOutputFieldPaths} />
          <label className={`flex items-center gap-2 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
            <UiCheckbox size="sm" checked={hasSummary} onChange={(e) => set({ summary: e.target.checked ? effectiveSummary : undefined })} />
            {t('workflows.form.summary')}
          </label>
          {hasSummary ? (
            <ExpressionField label={t('workflows.form.summaryText')} definitionId={definitionId} value={effectiveSummary as never} onChange={(expression) => set({ summary: expression })} context={ctx} getOutputFieldNames={getOutputFieldNames} getOutputFieldPaths={getOutputFieldPaths} />
          ) : null}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="flex flex-col gap-1">
              <label className={`flex items-center gap-2 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
                <UiCheckbox size="sm" checked={hasDueAt} onChange={(e) => set({ dueAt: e.target.checked ? effectiveDueAt : undefined })} />
                {t('workflows.form.dueDate')}
              </label>
              {hasDueAt ? (
                <ExpressionField label={t('workflows.form.dueAt')} definitionId={definitionId} value={effectiveDueAt as never} onChange={(expression) => set({ dueAt: expression })} context={ctx} getOutputFieldNames={getOutputFieldNames} getOutputFieldPaths={getOutputFieldPaths} />
              ) : null}
            </div>
            <div className="flex flex-col gap-1">
              <label className={`flex items-center gap-2 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
                <UiCheckbox size="sm" checked={hasFollowUpAt} onChange={(e) => set({ followUpAt: e.target.checked ? effectiveFollowUpAt : undefined })} />
                {t('workflows.form.followUp')}
              </label>
              {hasFollowUpAt ? (
                <ExpressionField label={t('workflows.form.followUpAt')} definitionId={definitionId} value={effectiveFollowUpAt as never} onChange={(expression) => set({ followUpAt: expression })} context={ctx} getOutputFieldNames={getOutputFieldNames} getOutputFieldPaths={getOutputFieldPaths} />
              ) : null}
            </div>
          </div>
          <p className={`text-xs font-normal ${TEXT_MUTED_CLASS}`}>{t('workflows.form.dueHint')}</p>
          <label className={`flex flex-col gap-1 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
            {t('workflows.form.workItemType')}
            <UiSelect size="sm" className="text-xs font-normal" value={(node.workItemType as string) ?? 'APPROVAL'} onChange={(e) => set({ workItemType: e.target.value })}>
              <option value="APPROVAL">{t('workflows.form.type.APPROVAL')}</option>
              <option value="REVIEW">{t('workflows.form.type.REVIEW')}</option>
              <option value="DATA_ENTRY">{t('workflows.form.type.DATA_ENTRY')}</option>
              <option value="DECISION">{t('workflows.form.type.DECISION')}</option>
              <option value="CONFIRMATION">{t('workflows.form.type.CONFIRMATION')}</option>
              <option value="EXCEPTION">{t('workflows.form.type.EXCEPTION')}</option>
              <option value="AI_REVIEW">{t('workflows.form.type.AI_REVIEW')}</option>
            </UiSelect>
          </label>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className={`flex flex-col gap-1 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
              {t('workflows.form.assignTo')}
              <UiSelect
                size="sm"
                className="text-xs font-normal"
                value={assignment.strategy}
                onChange={(e) => {
                  const strategy = e.target.value;
                  if (strategy === 'ROLE') set({ assignment: { strategy: 'ROLE', roleId: (assignment as { roleId?: string }).roleId ?? '' } });
                  else if (strategy === 'USER') set({ assignment: { strategy: 'USER', userId: (assignment as { userId?: string }).userId ?? '' } });
                  else if (strategy === 'SAME_AS_WORK_ITEM') set({ assignment: { strategy: 'SAME_AS_WORK_ITEM', workItemNodeKey: (assignment as { workItemNodeKey?: string }).workItemNodeKey ?? '' } });
                  else if (strategy === 'ROUND_ROBIN') set({ assignment: { strategy: 'ROUND_ROBIN', userIds: (assignment as { userIds?: string[] }).userIds ?? [] } });
                  else if (strategy === 'SHORTEST_QUEUE') set({ assignment: { strategy: 'SHORTEST_QUEUE', roleId: (assignment as { roleId?: string }).roleId ?? '' } });
                  else set({ assignment: { strategy: 'EXPRESSION', expression: (assignment as { expression?: unknown }).expression ?? { op: 'LITERAL', value: '' } } });
                }}
              >
                <option value="ROLE">{t('workflows.form.assign.role')}</option>
                <option value="USER">{t('workflows.form.assign.user')}</option>
                <option value="SAME_AS_WORK_ITEM">{t('workflows.form.assign.same')}</option>
                <option value="ROUND_ROBIN">{t('workflows.form.assign.roundRobin')}</option>
                <option value="SHORTEST_QUEUE">{t('workflows.form.assign.shortest')}</option>
                <option value="EXPRESSION">{t('workflows.form.assign.expression')}</option>
              </UiSelect>
            </label>
            {assignment.strategy === 'ROLE' ? (
              <label className={`flex flex-col gap-1 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
                {t('workflows.form.roleName')}
                <UiInput
                  size="sm"
                  aiAssist={false}
                  autoDir={false}
                  className="text-xs font-normal"
                  value={assignment.roleId ?? ''}
                  onChange={(e) => set({ assignment: { strategy: 'ROLE', roleId: e.target.value } })}
                />
              </label>
            ) : null}
            {assignment.strategy === 'USER' ? (
              <label className={`flex flex-col gap-1 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
                {t('workflows.form.userId')}
                <UiInput
                  size="sm"
                  aiAssist={false}
                  autoDir={false}
                  className="text-xs font-normal"
                  value={assignment.userId ?? ''}
                  onChange={(e) => set({ assignment: { strategy: 'USER', userId: e.target.value } })}
                />
              </label>
            ) : null}
            {assignment.strategy === 'SAME_AS_WORK_ITEM' ? (
              <label className={`flex flex-col gap-1 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
                {t('workflows.form.workItemKey')}
                <UiInput
                  size="sm"
                  aiAssist={false}
                  autoDir={false}
                  className="text-xs font-normal"
                  value={assignment.workItemNodeKey ?? ''}
                  onChange={(e) => set({ assignment: { strategy: 'SAME_AS_WORK_ITEM', workItemNodeKey: e.target.value } })}
                />
              </label>
            ) : null}
            {assignment.strategy === 'ROUND_ROBIN' ? (
              <label className={`flex flex-col gap-1 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
                {t('workflows.form.userIds')}
                <UiInput
                  size="sm"
                  aiAssist={false}
                  autoDir={false}
                  className="text-xs font-normal"
                  value={(assignment.userIds ?? []).join(', ')}
                  onChange={(e) => set({ assignment: { strategy: 'ROUND_ROBIN', userIds: e.target.value.split(',').map((part) => part.trim()).filter(Boolean) } })}
                />
              </label>
            ) : null}
            {assignment.strategy === 'SHORTEST_QUEUE' ? (
              <label className={`flex flex-col gap-1 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
                {t('workflows.form.roleName')}
                <UiInput
                  size="sm"
                  aiAssist={false}
                  autoDir={false}
                  className="text-xs font-normal"
                  value={assignment.roleId ?? ''}
                  onChange={(e) => set({ assignment: { strategy: 'SHORTEST_QUEUE', roleId: e.target.value } })}
                />
              </label>
            ) : null}
          </div>
          {assignment.strategy === 'EXPRESSION' ? (
            <ExpressionField
              label={t('workflows.form.assigneeExpression')}
              definitionId={definitionId}
              value={assignment.expression as never}
              onChange={(expression) => set({ assignment: { strategy: 'EXPRESSION', expression } })}
              context={ctx}
              getOutputFieldNames={getOutputFieldNames} getOutputFieldPaths={getOutputFieldPaths}
            />
          ) : null}
          <label className={`flex flex-col gap-1 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
            {t('workflows.form.outcomes')}
            <UiInput
              size="sm"
              aiAssist={false}
              autoDir={false}
              className="text-xs font-normal"
              value={allowedOutcomes.join(', ')}
              onChange={(e) => set({ allowedOutcomes: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })}
              placeholder="APPROVE, REJECT"
            />
            <p className={`text-xs font-normal ${TEXT_MUTED_CLASS}`}>{t('workflows.form.outcomesHint')}</p>
          </label>
          {allowedOutcomes.length > 0 ? (
            <div className="flex flex-col gap-1">
              <span className={`text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>{t('workflows.form.requireReason')}</span>
              <div className="flex flex-wrap gap-3">
                {allowedOutcomes.map((o) => {
                  const requireReasonOutcomes = (node.requireReasonOutcomes as string[] | undefined) ?? [];
                  const checked = requireReasonOutcomes.includes(o);
                  return (
                    <label key={o} className={`flex items-center gap-1.5 text-xs font-normal ${TEXT_DEFAULT_CLASS}`}>
                      <UiCheckbox
                        size="sm"
                        checked={checked}
                        onChange={(e) => {
                          const next = e.target.checked ? [...requireReasonOutcomes, o] : requireReasonOutcomes.filter((k) => k !== o);
                          set({ requireReasonOutcomes: next.length > 0 ? next : undefined });
                        }}
                      />
                      <bdi>{o}</bdi>
                    </label>
                  );
                })}
              </div>
              <p className={`text-xs font-normal ${TEXT_MUTED_CLASS}`}>{t('workflows.form.requireReasonHint')}</p>
            </div>
          ) : null}
          <label className={`flex flex-col gap-1 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
            {t('workflows.form.approvalGroup')}
            <UiInput
              size="sm"
              aiAssist={false}
              autoDir={false}
              className="text-xs font-normal"
              value={(node.approvalGroupKey as string) ?? ''}
              onChange={(e) => set({ approvalGroupKey: e.target.value.trim() === '' ? undefined : e.target.value })}
              placeholder={interpolateOperationsTemplate(t('workflows.form.example'), { example: 'purchase-order-approval' })}
            />
            <p className={`text-xs font-normal ${TEXT_MUTED_CLASS}`}>
              {t('workflows.form.approvalGroupHint')}
            </p>
          </label>
          <MappingFieldsEditor label={t('workflows.form.inputMapping')} definitionId={definitionId} mapping={asMapping(node.input)} onChange={(m) => set({ input: m })} context={ctx} getOutputFieldNames={getOutputFieldNames} getOutputFieldPaths={getOutputFieldPaths} />
          <label className={`flex flex-col gap-1 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
            {t('workflows.form.completionForm')}
            <UiSelect
              size="sm"
              className="text-xs font-normal"
              value={(node.formMode as string) ?? 'RAW_JSON'}
              onChange={(e) => set({ formMode: e.target.value })}
            >
              <option value="RAW_JSON">{t('workflows.form.formRaw')}</option>
              <option value="DYNAMIC_SCHEMA_FORM">{t('workflows.form.formDynamic')}</option>
              <option value="DESIGNED_COMPONENT">{t('workflows.form.formDesigned')}</option>
            </UiSelect>
            <p className={`text-xs font-normal ${TEXT_MUTED_CLASS}`}>
              {t('workflows.form.formHint')}
            </p>
          </label>
          {node.formMode === 'DESIGNED_COMPONENT' ? (
            <label className={`flex flex-col gap-1 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
              {t('workflows.form.componentRef')}
              <UiInput
                size="sm"
                aiAssist={false}
                autoDir={false}
                className="text-xs font-normal"
                value={(node.formComponentRef as string) ?? ''}
                onChange={(e) => set({ formComponentRef: e.target.value })}
                placeholder={interpolateOperationsTemplate(t('workflows.form.example'), { example: 'workflows/approval-review-form' })}
              />
            </label>
          ) : null}
          <EscalationPolicyEditor
            definitionId={definitionId}
            policy={node.escalationPolicy as EscalationPolicy | undefined}
            onChange={(policy) => set({ escalationPolicy: policy })}
            context={ctx}
            getOutputFieldNames={getOutputFieldNames}
            getOutputFieldPaths={getOutputFieldPaths}
          />
        </div>
      );
    }

    case 'PARALLEL_JOIN': {
      const parallelJoinMode = (node.mode as string) ?? 'ALL';
      return (
        <div className="flex flex-col gap-2">
          <label className={`flex flex-col gap-1 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
            {t('workflows.form.joinMode')}
            <UiSelect size="sm" className="text-xs font-normal" value={parallelJoinMode} onChange={(e) => set({ mode: e.target.value })}>
              <option value="ALL">{t('workflows.form.joinAll')}</option>
              <option value="ANY">{t('workflows.form.joinAny')}</option>
              <option value="THRESHOLD">{t('workflows.form.joinThreshold')}</option>
            </UiSelect>
          </label>
          {parallelJoinMode === 'THRESHOLD' ? (
            <label className={`flex flex-col gap-1 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
              {t('workflows.form.threshold')}
              <UiInput type="number" size="sm" aiAssist={false} min={1} className="text-xs font-normal" value={(node.thresholdCount as number | undefined) ?? 1} onChange={(e) => set({ thresholdCount: Number(e.target.value) })} />
            </label>
          ) : null}
          <label className={`flex items-center gap-2 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
            <UiCheckbox size="sm" checked={Boolean(node.cancelRemaining)} onChange={(e) => set({ cancelRemaining: e.target.checked })} />
            {t('workflows.form.cancelRemaining')}
          </label>
          <p className={`text-xs font-normal ${TEXT_MUTED_CLASS}`}>
            {t('workflows.form.joinHint')}
          </p>
        </div>
      );
    }

    case 'WAIT_EVENT': {
      const timeout = node.timeout as { afterMs: unknown; outcomeKey: string } | undefined;
      const hasTimeout = Boolean(timeout);
      const effectiveTimeout = timeout ?? { afterMs: { op: 'LITERAL', value: 86_400_000 }, outcomeKey: 'TIMEOUT' };
      return (
        <div className="flex flex-col gap-3">
          <label className={`flex flex-col gap-1 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
            {t('workflows.form.eventName')}
            <UiInput
              size="sm"
              aiAssist={false}
              autoDir={false}
              className="text-xs font-normal"
              value={(node.eventName as string) ?? ''}
              onChange={(e) => set({ eventName: e.target.value })}
              placeholder={interpolateOperationsTemplate(t('workflows.form.example'), { example: 'payment.captured' })}
            />
          </label>
          <ExpressionField
            label={t('workflows.form.correlation')}
            definitionId={definitionId}
            value={node.correlation as never}
            onChange={(expression) => set({ correlation: expression })}
            context={ctx}
            getOutputFieldNames={getOutputFieldNames} getOutputFieldPaths={getOutputFieldPaths}
          />
          <label className={`flex items-center gap-2 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
            <UiCheckbox size="sm" checked={hasTimeout} onChange={(e) => set({ timeout: e.target.checked ? effectiveTimeout : undefined })} />
            {t('workflows.form.timeout')}
          </label>
          {hasTimeout ? (
            <div className={`flex flex-col gap-2 rounded border p-2 ${BORDER_SUBTLE_CLASS}`}>
              <ExpressionField
                label={t('workflows.form.afterMs')}
                definitionId={definitionId}
                value={effectiveTimeout.afterMs as never}
                onChange={(expression) => set({ timeout: { ...effectiveTimeout, afterMs: expression } })}
                context={ctx}
                getOutputFieldNames={getOutputFieldNames} getOutputFieldPaths={getOutputFieldPaths}
              />
              <label className={`flex flex-col gap-1 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
                {t('workflows.form.timeoutOutcome')}
                <UiInput
                  size="sm"
                  aiAssist={false}
                  autoDir={false}
                  className="text-xs font-normal"
                  value={effectiveTimeout.outcomeKey}
                  onChange={(e) => set({ timeout: { ...effectiveTimeout, outcomeKey: e.target.value } })}
                  placeholder={t('workflows.form.timeoutOutcomeHint')}
                />
              </label>
            </div>
          ) : null}
        </div>
      );
    }

    case 'SUBFLOW': {
      const ref = (node.workflowDefinitionRef ?? { workflowDefinitionKey: '' }) as { workflowDefinitionKey: string; scopeKey?: string };
      const cancelEvent = node.cancelEvent as { eventName: string; correlation: unknown } | undefined;
      const hasCancelEvent = Boolean(cancelEvent);
      const effectiveCancelEvent = cancelEvent ?? { eventName: '', correlation: { op: 'LITERAL', value: '' } };
      // p-99/WFT-9 — cancelEvent.correlation evaluates like WAIT_EVENT's own correlation (no
      // CURRENT_EVENT at that point), so it gets the same context flag WAIT_EVENT nodes get; `input`
      // above stays on the plain shared `ctx` (CURRENT_EVENT is never legal there).
      const cancelEventCtx: Ctx = { ...ctx, isWaitEventContext: true };
      return (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className={`flex flex-col gap-1 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
              {t('workflows.form.subflowKey')}
              <UiInput
                size="sm"
                aiAssist={false}
                autoDir={false}
                className="text-xs font-normal"
                value={ref.workflowDefinitionKey}
                onChange={(e) => set({ workflowDefinitionRef: { ...ref, workflowDefinitionKey: e.target.value } })}
                placeholder={interpolateOperationsTemplate(t('workflows.form.example'), { example: 'refund-child-process' })}
              />
            </label>
            <label className={`flex flex-col gap-1 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
              {t('workflows.form.scopeKey')}
              <UiInput
                size="sm"
                aiAssist={false}
                autoDir={false}
                className="text-xs font-normal"
                value={ref.scopeKey ?? ''}
                onChange={(e) => set({ workflowDefinitionRef: { ...ref, scopeKey: e.target.value || undefined } })}
              />
            </label>
          </div>
          <MappingFieldsEditor label={t('workflows.form.inputMapping')} definitionId={definitionId} mapping={asMapping(node.input)} onChange={(m) => set({ input: m })} context={ctx} getOutputFieldNames={getOutputFieldNames} getOutputFieldPaths={getOutputFieldPaths} />
          <label className={`flex items-center gap-2 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
            <UiCheckbox size="sm" checked={hasCancelEvent} onChange={(e) => set({ cancelEvent: e.target.checked ? effectiveCancelEvent : undefined })} />
            {t('workflows.form.cancelEvent')}
          </label>
          {hasCancelEvent ? (
            <div className={`flex flex-col gap-2 rounded border p-2 ${BORDER_SUBTLE_CLASS}`}>
              <label className={`flex flex-col gap-1 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
                {t('workflows.form.cancelEventName')}
                <UiInput
                  size="sm"
                  aiAssist={false}
                  autoDir={false}
                  className="text-xs font-normal"
                  value={effectiveCancelEvent.eventName}
                  onChange={(e) => set({ cancelEvent: { ...effectiveCancelEvent, eventName: e.target.value } })}
                  placeholder={interpolateOperationsTemplate(t('workflows.form.example'), { example: 'order.cancelled' })}
                />
              </label>
              <ExpressionField
                label={t('workflows.form.correlation')}
                definitionId={definitionId}
                value={effectiveCancelEvent.correlation as never}
                onChange={(expression) => set({ cancelEvent: { ...effectiveCancelEvent, correlation: expression } })}
                context={cancelEventCtx}
                getOutputFieldNames={getOutputFieldNames} getOutputFieldPaths={getOutputFieldPaths}
              />
              <p className={`text-xs font-normal ${TEXT_MUTED_CLASS}`}>
                {t('workflows.form.cancelEventHint')}
              </p>
            </div>
          ) : null}
        </div>
      );
    }

    default:
      return (
        <p className={`text-xs ${TEXT_MUTED_CLASS}`}>
          {t('workflows.form.noForm')}
        </p>
      );
  }
};

export const NODE_KINDS_WITH_FORM = new Set(['ACTION', 'FOR_EACH', 'LOOP', 'DECISION', 'SWITCH', 'END', 'FAIL', 'DELAY', 'WORK_ITEM', 'PARALLEL_JOIN', 'WAIT_EVENT', 'SUBFLOW']);
