import React, { useMemo, useState } from 'react';
import { BookOpen, ClipboardPaste } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import { QueryErrorPanel } from '../../../shared/ui/QueryErrorPanel';
import { AppButton, AppSearchBox } from '../../../shared/ui';
import { cn } from '../../../lib/utils';
import { useServerFunctionsCatalogQuery } from '../../../shared/api/queries/server-functions';
import { isCatalogHiddenServerFunction } from '../../../shared/api/contracts/server-functions/reservedFunctions';
import type { ServerFunctionItem } from '../../../shared/api/contracts/server-functions/types';
import {
  buildServerFunctionSwaggerUrl,
  openServerFunctionDocUrl,
} from '../../../shared/server-functions/serverFunctionDocsUrls';
import { ExpressionField } from './ExpressionField';
import {
  filterServerFunctionsForInternalApi,
  resolveServerFunctionSample,
  serverFunctionDocDescription,
  serverFunctionDocSummary,
} from './internalApiCallFormUtils';
import type { CanonicalExpression, CanonicalMapping } from '../types';
import {
  BORDER_DEFAULT_CLASS,
  BORDER_SUBTLE_CLASS,
  DIVIDE_SUBTLE_CLASS,
  SURFACE_BG_CLASS,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
  TEXT_STRONG_CLASS,
} from '../../../shared/ui/neutralTones';

type Ctx = {
  consumerNodeKey: string | null;
  isWaitEventContext: boolean;
  isWorkItemOutputContext: boolean;
  isOutputAssignmentContext: boolean;
  isForEachItemContext: boolean;
};

const literalValueOf = (expression: CanonicalExpression | undefined): unknown =>
  expression?.op === 'LITERAL' ? (expression as { value: unknown }).value : undefined;

/**
 * Dedicated form for `integration.internal-api-call` — pick a managed Server Function by search
 * (id, path, docs, samples) and map the Test Console payload envelope.
 */
export const InternalApiCallActionForm: React.FC<{
  definitionId: number;
  input: CanonicalMapping;
  onChangeInput: (mapping: CanonicalMapping) => void;
  context: Ctx;
  getOutputFieldNames?: (nodeKey: string) => string[];
  getOutputFieldPaths?: (nodeKey: string) => string[][];
}> = ({ definitionId, input, onChangeInput, context, getOutputFieldNames, getOutputFieldPaths }) => {
  const t = useOptionalCultureT();
  const [query, setQuery] = useState('');
  const catalogQuery = useServerFunctionsCatalogQuery();

  const functions = useMemo(
    () => (catalogQuery.data?.functions ?? []).filter((fn) => !isCatalogHiddenServerFunction(fn)),
    [catalogQuery.data?.functions],
  );

  const matches = useMemo(
    () => filterServerFunctionsForInternalApi(functions, query),
    [functions, query],
  );

  const functionIdExpression = input.fields?.functionId?.expression;
  const selectedId = typeof literalValueOf(functionIdExpression) === 'string'
    ? String(literalValueOf(functionIdExpression))
    : '';
  const selected = functions.find((fn) => fn.id === selectedId) ?? null;

  const setInputField = (name: string, expression: CanonicalExpression) => {
    onChangeInput({ type: 'OBJECT', fields: { ...input.fields, [name]: { type: 'EXPRESSION', expression } } });
  };

  const selectFunction = (fn: ServerFunctionItem) => {
    const nextFields = {
      ...input.fields,
      functionId: { type: 'EXPRESSION' as const, expression: { op: 'LITERAL' as const, value: fn.id } },
    };
    const currentPayload = literalValueOf(input.fields?.payload?.expression);
    const payloadIsEmpty = currentPayload === undefined
      || currentPayload === null
      || (typeof currentPayload === 'object' && !Array.isArray(currentPayload) && Object.keys(currentPayload as object).length === 0);
    if (payloadIsEmpty) {
      const nextSample = resolveServerFunctionSample(fn);
      if (nextSample) {
        nextFields.payload = { type: 'EXPRESSION', expression: { op: 'LITERAL', value: nextSample } };
      }
    }
    onChangeInput({ type: 'OBJECT', fields: nextFields });
  };

  const applySample = () => {
    if (!selected) return;
    const sample = resolveServerFunctionSample(selected);
    if (!sample) return;
    setInputField('payload', { op: 'LITERAL', value: sample });
  };

  const summary = selected ? serverFunctionDocSummary(selected) : null;
  const description = selected ? serverFunctionDocDescription(selected) : null;
  const validationFields = selected?.metadataJson?.derived?.docHints?.validationFields ?? [];
  const sample = selected ? resolveServerFunctionSample(selected) : null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <span className={`text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>{t('workflows.form.serverFunction')}</span>
        <AppSearchBox
          value={query}
          onChange={setQuery}
          placeholder={t('workflows.form.functionSearch')}
          ariaLabel={t('workflows.form.functionSearchAria')}
        />
        <div className={`max-h-48 overflow-y-auto rounded border ${BORDER_DEFAULT_CLASS} ${SURFACE_BG_CLASS}`}>
          {catalogQuery.isLoading ? (
            <p className={`px-3 py-4 text-center text-xs ${TEXT_MUTED_CLASS}`}>{t('workflows.form.functionsLoading')}</p>
          ) : catalogQuery.isError && !catalogQuery.data ? (
            <QueryErrorPanel
              message={t('workflows.form.functionsFailed')}
              isRetrying={catalogQuery.isFetching}
              onRetry={() => { void catalogQuery.refetch(); }}
            />
          ) : matches.length === 0 ? (
            <p className={`px-3 py-4 text-center text-xs ${TEXT_MUTED_CLASS}`}>
              {query.trim() ? interpolateOperationsTemplate(t('workflows.form.functionsNoMatch'), { query: query.trim() }) : t('workflows.form.functionsNone')}
            </p>
          ) : (
            <ul className={`divide-y ${DIVIDE_SUBTLE_CLASS}`}>
              {matches.map((fn) => {
                const isSelected = fn.id === selectedId;
                return (
                  <li key={fn.id}>
                    <button
                      type="button"
                      onClick={() => selectFunction(fn)}
                      className={cn(
                        'flex w-full flex-col items-start px-2.5 py-1.5 text-start',
                        isSelected ? 'bg-indigo-50' : 'hover:bg-slate-50',
                      )}
                    >
                      <span className={`truncate text-xs font-semibold ${TEXT_STRONG_CLASS}`}>{fn.id}</span>
                      <bdi className={`truncate font-mono text-xs ${TEXT_MUTED_CLASS}`}>
                        {fn.method} {fn.path}
                      </bdi>
                      {serverFunctionDocSummary(fn) ? (
                        <span className={`mt-0.5 line-clamp-1 text-xs ${TEXT_MUTED_CLASS}`}>{serverFunctionDocSummary(fn)}</span>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      <ExpressionField
        label={t('workflows.form.functionId')}
        definitionId={definitionId}
        value={functionIdExpression}
        onChange={(expression) => setInputField('functionId', expression)}
        context={context}
        placeholder={t('workflows.form.functionIdHint')}
        getOutputFieldNames={getOutputFieldNames}
        getOutputFieldPaths={getOutputFieldPaths}
      />

      {selected ? (
        <div className={`flex flex-col gap-1.5 rounded border bg-slate-50/80 p-2 ${BORDER_SUBTLE_CLASS}`}>
          <span className={`text-xs font-semibold ${TEXT_DEFAULT_CLASS}`}>
            <bdi className="font-mono">{selected.method} {selected.path}</bdi>
          </span>
          {summary ? <p className={`text-xs ${TEXT_SECONDARY_CLASS}`}>{summary}</p> : null}
          {description && description !== summary ? (
            <p className={`text-xs leading-snug ${TEXT_MUTED_CLASS}`}>{description}</p>
          ) : null}
          {validationFields.length > 0 ? (
            <p className={`text-xs ${TEXT_MUTED_CLASS}`}>
              {interpolateOperationsTemplate(t('workflows.form.functionFields'), { fields: validationFields.join(', ') })}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2 pt-0.5">
            <AppButton type="button" intent="utility" size="sm" onClick={applySample} disabled={!sample}>
              <ClipboardPaste className="h-3.5 w-3.5" aria-hidden />
              {t('workflows.form.useSample')}
            </AppButton>
            <AppButton
              type="button"
              intent="utility"
              size="sm"
              onClick={() => openServerFunctionDocUrl(buildServerFunctionSwaggerUrl('function', selected.id))}
            >
              <BookOpen className="h-3.5 w-3.5" aria-hidden />
              {t('workflows.form.openDocs')}
            </AppButton>
          </div>
        </div>
      ) : null}

      <ExpressionField
        label={t('workflows.form.payload')}
        definitionId={definitionId}
        value={input.fields?.payload?.expression}
        onChange={(expression) => setInputField('payload', expression)}
        context={context}
        placeholder={t('workflows.form.payloadHint')}
        getOutputFieldNames={getOutputFieldNames}
        getOutputFieldPaths={getOutputFieldPaths}
      />
    </div>
  );
};
