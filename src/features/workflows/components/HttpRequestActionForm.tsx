import React, { useState } from 'react';
import { Lock, Plus, Trash2 } from 'lucide-react';
import { cn } from '../../../lib/utils';
import { ICON_ACTION_BUTTON_MD_CLASS, ICON_ACTION_DELETE_CLASS } from '../../../shared/ui/surfaceClasses';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import { AppButton, UiInput, UiSelect } from '../../../shared/ui';
import { ExpressionField } from './ExpressionField';
import type { CanonicalExpression, CanonicalMapping, WorkflowSecretReference } from '../types';
import { BORDER_DEFAULT_CLASS, TEXT_DEFAULT_CLASS, TEXT_MUTED_CLASS } from '../../../shared/ui/neutralTones';

const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;

type Ctx = { consumerNodeKey: string | null; isWaitEventContext: boolean; isWorkItemOutputContext: boolean; isOutputAssignmentContext: boolean; isForEachItemContext: boolean };

const literalValueOf = (expression: CanonicalExpression | undefined): unknown =>
  expression?.op === 'LITERAL' ? (expression as { value: unknown }).value : undefined;

const isPlainObjectLiteral = (value: unknown): value is Record<string, string> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Dedicated form for the corePack `integration.http-request` Action — the generic schema-driven
 * `ActionFieldsMappingEditor` already technically supports every field (enum quick-picks cover
 * Method), but a first-class HTTP client experience is worth the one-action investment: a real
 * Method dropdown, Body hidden for GET, and a proper multi-row header editor. Headers stay
 * type-system-honest: `config.headers` is still exactly one `CanonicalExpression` (no "build an
 * object from N sub-expressions" op exists in the closed AWM `CanonicalExpression` union), so the
 * row editor only activates when that expression is (or has just been initialized as) a plain
 * `LITERAL` object — a non-literal (e.g. an "@" reference to an upstream node's headers object)
 * falls back to the normal single `ExpressionField`, same as any other field.
 */
export const HttpRequestActionForm: React.FC<{
  definitionId: number;
  input: CanonicalMapping;
  config: CanonicalMapping;
  onChangeInput: (mapping: CanonicalMapping) => void;
  onChangeConfig: (mapping: CanonicalMapping) => void;
  context: Ctx;
  getOutputFieldNames?: (nodeKey: string) => string[];
  getOutputFieldPaths?: (nodeKey: string) => string[][];
  /** Registered secret references (name + label only, never a value) — one-click pick per header. */
  secretReferences?: WorkflowSecretReference[];
}> = ({ definitionId, input, config, onChangeInput, onChangeConfig, context, getOutputFieldNames, getOutputFieldPaths, secretReferences }) => {
  const t = useOptionalCultureT();
  const [newHeaderName, setNewHeaderName] = useState('');

  const methodExpression = input.fields?.method?.expression;
  const method = typeof literalValueOf(methodExpression) === 'string' ? String(literalValueOf(methodExpression)) : 'GET';

  const setInputField = (name: string, expression: CanonicalExpression) => {
    onChangeInput({ type: 'OBJECT', fields: { ...input.fields, [name]: { type: 'EXPRESSION', expression } } });
  };

  const headersExpression = config.fields?.headers?.expression;
  const headersLiteral = isPlainObjectLiteral(literalValueOf(headersExpression)) ? (literalValueOf(headersExpression) as Record<string, string>) : null;

  const setHeadersLiteral = (next: Record<string, string>) => {
    onChangeConfig({ type: 'OBJECT', fields: { ...config.fields, headers: { type: 'EXPRESSION', expression: { op: 'LITERAL', value: next } } } });
  };

  const addHeader = () => {
    const name = newHeaderName.trim();
    if (!name || (headersLiteral && name in headersLiteral)) return;
    setHeadersLiteral({ ...(headersLiteral ?? {}), [name]: '' });
    setNewHeaderName('');
  };

  const removeHeader = (name: string) => {
    if (!headersLiteral) return;
    const next = { ...headersLiteral };
    delete next[name];
    setHeadersLiteral(next);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-[110px_1fr] gap-2">
        <label className={`flex flex-col gap-1 text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
          {t('workflows.form.httpMethod')}
          <UiSelect
            size="sm"
            ariaLabel={t('workflows.form.httpMethodAria')}
            value={HTTP_METHODS.includes(method as (typeof HTTP_METHODS)[number]) ? method : 'GET'}
            onChange={(e) => setInputField('method', { op: 'LITERAL', value: e.target.value })}
          >
            {HTTP_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}
          </UiSelect>
        </label>
        <ExpressionField
          label="URL"
          definitionId={definitionId}
          value={input.fields?.url?.expression}
          onChange={(expression) => setInputField('url', expression)}
          context={context}
          placeholder="https://api.example.com/resource"
          getOutputFieldNames={getOutputFieldNames} getOutputFieldPaths={getOutputFieldPaths}
        />
      </div>

      <div className={`flex flex-col gap-1.5 rounded border p-2 ${BORDER_DEFAULT_CLASS}`}>
        <span className={`text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>{t('workflows.form.headers')}</span>
        {/* `config.headers` is a secretReferenceFields subtree: every value resolves as a secret name at run time. */}
        <div className="flex items-center gap-1 text-xs font-semibold text-amber-700">
          <Lock className="h-3 w-3 shrink-0" />
          {t('workflows.form.headersHint')}
        </div>
        {headersLiteral ? (
          <>
            {Object.keys(headersLiteral).length === 0 ? <p className={`text-xs ${TEXT_MUTED_CLASS}`}>{t('workflows.form.noHeaders')}</p> : null}
            {Object.entries(headersLiteral).map(([name, value]) => (
              <div key={name} className="flex flex-col gap-1 pb-1.5">
                <div className="flex items-center gap-1.5">
                  <bdi dir="ltr" className={`min-w-0 flex-1 break-all font-mono text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>{name}</bdi>
                  <button
                    type="button"
                    className={cn(ICON_ACTION_BUTTON_MD_CLASS, ICON_ACTION_DELETE_CLASS)}
                    tabIndex={-1}
                    onClick={() => removeHeader(name)}
                    title={t('workflows.form.removeHeader')}
                    aria-label={t('workflows.form.removeHeader')}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <UiInput
                  size="sm"
                  aiAssist={false}
                  className="w-full text-xs"
                  value={value}
                  ariaLabel={interpolateOperationsTemplate(t('workflows.form.headerSecretAria'), { name })}
                  onChange={(e) => setHeadersLiteral({ ...headersLiteral, [name]: e.target.value })}
                  placeholder={t('workflows.form.headerSecretExample')}
                />
                {secretReferences && secretReferences.length > 0 ? (
                  <UiSelect
                    size="sm"
                    ariaLabel={interpolateOperationsTemplate(t('workflows.form.headerSecretAria'), { name })}
                    placeholder={t('workflows.form.headerSecretPick')}
                    value=""
                    onChange={(e) => {
                      if (e.target.value) setHeadersLiteral({ ...headersLiteral, [name]: e.target.value });
                    }}
                  >
                    {secretReferences.map((ref) => (
                      <option key={ref.id} value={ref.name}>
                        {ref.label} ({ref.name})
                      </option>
                    ))}
                  </UiSelect>
                ) : null}
              </div>
            ))}
            <div className="flex gap-1.5">
              <UiInput
                size="sm"
                aiAssist={false}
                value={newHeaderName}
                onChange={(e) => setNewHeaderName(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addHeader(); } }}
                placeholder={t('workflows.form.headerName')}
                className="flex-1 text-xs"
              />
              <AppButton type="button" intent="secondary" size="sm" onClick={addHeader} disabled={!newHeaderName.trim()}>
                <Plus className="h-3.5 w-3.5" />
                {t('workflows.form.add')}
              </AppButton>
            </div>
          </>
        ) : (
          <>
            <ExpressionField
              label=""
              ariaLabel={t('workflows.form.headers')}
              definitionId={definitionId}
              value={headersExpression}
              onChange={(expression) => onChangeConfig({ type: 'OBJECT', fields: { ...config.fields, headers: { type: 'EXPRESSION', expression } } })}
              context={context}
              placeholder={t('workflows.form.headersRaw')}
              getOutputFieldNames={getOutputFieldNames} getOutputFieldPaths={getOutputFieldPaths}
            />
            <AppButton type="button" intent="utility" size="sm" className="self-start" onClick={() => setHeadersLiteral({})}>
              <Plus className="h-3.5 w-3.5" />
              {t('workflows.form.headersBlank')}
            </AppButton>
          </>
        )}
      </div>

      {method !== 'GET' ? (
        <ExpressionField
          label={t('workflows.form.httpBody')}
          definitionId={definitionId}
          value={input.fields?.body?.expression}
          onChange={(expression) => setInputField('body', expression)}
          context={context}
          placeholder={t('workflows.form.httpBodyHint')}
          getOutputFieldNames={getOutputFieldNames} getOutputFieldPaths={getOutputFieldPaths}
        />
      ) : null}

      <ExpressionField
        label={t('workflows.form.maxBytes')}
        definitionId={definitionId}
        value={config.fields?.maxResponseBytes?.expression}
        onChange={(expression) => onChangeConfig({ type: 'OBJECT', fields: { ...config.fields, maxResponseBytes: { type: 'EXPRESSION', expression } } })}
        context={context}
        placeholder={t('workflows.form.maxBytesHint')}
        getOutputFieldNames={getOutputFieldNames} getOutputFieldPaths={getOutputFieldPaths}
      />
    </div>
  );
};
