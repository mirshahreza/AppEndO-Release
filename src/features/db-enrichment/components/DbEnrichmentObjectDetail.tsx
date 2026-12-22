import React, { useMemo, useState } from 'react';
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, KeyRound, PenLine, RefreshCw } from 'lucide-react';
import type {
  DbEnrichmentColumnKnowledge,
  DbEnrichmentDefinitionInsight,
  DbEnrichmentItemKind,
  DbEnrichmentKnowledge,
  DbEnrichmentObjectRef,
  DbEnrichmentObjectSummary,
} from '../../../shared/api/contracts/db-enrichment';
import {
  formatDbEnrichmentError,
  useEditDbEnrichmentItemMutation,
  useRerunDbEnrichmentObjectMutation,
} from '../../../shared/api/queries/dbEnrichment';
import { useCultureT } from '../../../core/culture/CultureContext';
import {
  AppButton,
  showAppFeedbackToast,
  TEXT_MUTED_CLASS,
  TEXT_STRONG_CLASS,
  TEXT_SUBTLE_CLASS,
  TYPE_CAPTION_CLASS,
  TYPE_EYEBROW_CLASS,
  TYPE_IDENTIFIER_CLASS,
} from '../../../shared/ui';
import { cn } from '../../../lib/utils';
import {
  BADGE_BASE_CLASS,
  ITEM_STATUS_BADGE_CLASS,
  ITEM_STATUS_LABEL_KEY,
  OBJECT_TYPE_LABEL_KEY,
  formatPercent,
} from '../utils/dbEnrichmentLabels';
import { DbEnrichmentEditableText } from './DbEnrichmentEditableText';

const SECTION_TITLE_CLASS = `${TYPE_EYEBROW_CLASS} ${TEXT_MUTED_CLASS}`;

const objectKey = (ref: DbEnrichmentObjectRef): string => `${ref.objectType}:${ref.objectName}`;

/** A name as a definition writes it (`dbo.[Orders]`), reduced to the bare object name. */
const bareName = (name: string): string => (name.split('.').pop() ?? name).replace(/^\[|\]$/g, '').replace(/^"|"$/g, '').toLowerCase();

/** One lineage entry: an object of the knowledge base, or a name the definition uses that is not one. */
export type DbEnrichmentLineageEntry = { name: string; ref: DbEnrichmentObjectRef | null };

/**
 * #112 Phase 2 — the object's lineage. Upstream: what it depends on and what its definition reads.
 * Downstream: what uses it. Writes: what its definition changes. Names resolve to objects of the
 * knowledge base when they can. Exported for tests.
 */
export const buildDbEnrichmentLineage = (
  item: Pick<DbEnrichmentKnowledge, 'dependsOn' | 'usedBy' | 'definitionInsight'>,
  objects: ReadonlyArray<Pick<DbEnrichmentObjectSummary, 'objectType' | 'objectName'>>,
): { upstream: DbEnrichmentLineageEntry[]; downstream: DbEnrichmentLineageEntry[]; writes: DbEnrichmentLineageEntry[] } => {
  const byName = new Map<string, DbEnrichmentObjectRef>();
  for (const object of objects) {
    const key = object.objectName.toLowerCase();
    if (!byName.has(key)) byName.set(key, { objectType: object.objectType, objectName: object.objectName });
  }
  const collect = (refs: DbEnrichmentObjectRef[], names: string[]): DbEnrichmentLineageEntry[] => {
    const seen = new Set<string>();
    const entries: DbEnrichmentLineageEntry[] = [];
    const add = (entry: DbEnrichmentLineageEntry) => {
      const key = entry.ref ? objectKey(entry.ref).toLowerCase() : `?:${bareName(entry.name)}`;
      if (seen.has(key)) return;
      seen.add(key);
      entries.push(entry);
    };
    for (const ref of refs) add({ name: ref.objectName, ref });
    for (const name of names) add({ name, ref: byName.get(bareName(name)) ?? null });
    return entries;
  };
  return {
    upstream: collect(item.dependsOn, item.definitionInsight?.reads ?? []),
    downstream: collect(item.usedBy, []),
    writes: collect([], item.definitionInsight?.writes ?? []),
  };
};

const LineageRow: React.FC<{
  title: string;
  icon: React.ReactNode;
  entries: DbEnrichmentLineageEntry[];
  onOpen: (ref: DbEnrichmentObjectRef) => void;
}> = ({ title, icon, entries, onOpen }) => {
  if (entries.length === 0) return null;
  return (
    <div>
      <p className={`flex items-center gap-1 ${TYPE_CAPTION_CLASS} font-semibold text-slate-600`}>{icon}{title}</p>
      <div className="mt-0.5 flex flex-wrap gap-1.5">
        {entries.map((entry) => (entry.ref ? (
          <button
            key={objectKey(entry.ref)}
            type="button"
            onClick={() => onOpen(entry.ref!)}
            className={`rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 ${TYPE_IDENTIFIER_CLASS} text-slate-700 hover:border-violet-300 hover:text-violet-700`}
            dir="ltr"
          >
            {entry.ref.objectName}
          </button>
        ) : (
          <span key={entry.name} className={`rounded border border-dashed border-slate-200 px-1.5 py-0.5 ${TYPE_IDENTIFIER_CLASS} ${TEXT_SUBTLE_CLASS}`} dir="ltr">
            {entry.name}
          </span>
        )))}
      </div>
    </div>
  );
};

const LineageSection: React.FC<{
  item: DbEnrichmentKnowledge;
  objects: ReadonlyArray<DbEnrichmentObjectSummary>;
  onOpen: (ref: DbEnrichmentObjectRef) => void;
}> = ({ item, objects, onOpen }) => {
  const t = useCultureT();
  const lineage = useMemo(() => buildDbEnrichmentLineage(item, objects), [item, objects]);
  if (lineage.upstream.length + lineage.downstream.length + lineage.writes.length === 0) return null;
  return (
    <section className="flex flex-col gap-2" data-testid="db-enrichment-lineage">
      <h4 className={SECTION_TITLE_CLASS}>{t('dbEnrichment.explorer.lineage')}</h4>
      <LineageRow title={t('dbEnrichment.explorer.upstream')} icon={<ArrowDownLeft className="h-3 w-3 text-sky-600" />} entries={lineage.upstream} onOpen={onOpen} />
      <LineageRow title={t('dbEnrichment.explorer.writes')} icon={<PenLine className="h-3 w-3 text-amber-600" />} entries={lineage.writes} onOpen={onOpen} />
      <LineageRow title={t('dbEnrichment.explorer.downstream')} icon={<ArrowUpRight className="h-3 w-3 text-violet-600" />} entries={lineage.downstream} onOpen={onOpen} />
    </section>
  );
};

const ColumnFacts: React.FC<{ column: DbEnrichmentColumnKnowledge }> = ({ column }) => {
  const t = useCultureT();
  const glossary = (column.valueGlossary ?? []).filter((entry) => entry.meaning.trim());
  const profile = column.profile;
  return (
    <>
      {glossary.length > 0 ? (
        <p className={`mt-0.5 ${TYPE_CAPTION_CLASS} ${TEXT_MUTED_CLASS}`}>
          {glossary.map((entry) => `${entry.value} = ${entry.meaning}`).join(' · ')}
        </p>
      ) : null}
      {profile ? (
        <p className={`mt-0.5 flex flex-wrap gap-x-2 ${TYPE_CAPTION_CLASS} ${TEXT_SUBTLE_CLASS}`}>
          <span>{t(`dbEnrichment.category.${profile.category}`)}</span>
          {profile.nullRatio !== null ? <span>{t('dbEnrichment.explorer.nulls').replace('{value}', formatPercent(profile.nullRatio))}</span> : null}
          {profile.distinctCount !== null ? <span>{t('dbEnrichment.explorer.distinct').replace('{value}', String(profile.distinctCount))}</span> : null}
          {profile.patterns.map((pattern) => <span key={pattern} className="text-sky-600">{t(`dbEnrichment.pattern.${pattern}`)}</span>)}
          {profile.personal ? <span className="font-semibold text-rose-600">{t('dbEnrichment.explorer.personal')}</span> : null}
        </p>
      ) : null}
    </>
  );
};

const TextList: React.FC<{ title: string; entries: string[] }> = ({ title, entries }) => {
  if (entries.length === 0) return null;
  return (
    <div>
      <p className={`${TYPE_CAPTION_CLASS} font-semibold text-slate-600`}>{title}</p>
      <ul className="mt-0.5 list-disc space-y-0.5 ps-4 text-xs text-slate-700">
        {entries.map((entry, index) => <li key={`${index}-${entry}`}>{entry}</li>)}
      </ul>
    </div>
  );
};

/** #112 Phase 2 — what was read from a view, procedure, function or trigger definition (lineage is its own section). */
const DefinitionInsightSection: React.FC<{ insight: DbEnrichmentDefinitionInsight }> = ({ insight }) => {
  const t = useCultureT();
  return (
    <section className="flex flex-col gap-2" data-testid="db-enrichment-definition-insight">
      <h4 className={SECTION_TITLE_CLASS}>{t('dbEnrichment.explorer.insight')}</h4>
      {!insight.grounded ? (
        <p className={`flex items-start gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 ${TYPE_CAPTION_CLASS} text-amber-800`}>
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{t('dbEnrichment.explorer.ungrounded').replace('{names}', insight.ungroundedNames.join(', '))}</span>
        </p>
      ) : null}
      {insight.truncated ? <p className={`${TYPE_CAPTION_CLASS} ${TEXT_MUTED_CLASS}`}>{t('dbEnrichment.explorer.truncated')}</p> : null}
      {insight.output ? (
        <p className="text-xs text-slate-700"><span className="font-semibold text-slate-600">{t('dbEnrichment.explorer.output')}: </span>{insight.output}</p>
      ) : null}
      <TextList title={t('dbEnrichment.explorer.filters')} entries={insight.filters} />
      <TextList title={t('dbEnrichment.explorer.rules')} entries={insight.rules} />
      {insight.whenToUse ? (
        <p className="text-xs text-slate-700"><span className="font-semibold text-slate-600">{t('dbEnrichment.explorer.whenToUse')}: </span>{insight.whenToUse}</p>
      ) : null}
      {insight.exampleCall ? (
        <div>
          <p className={`${TYPE_CAPTION_CLASS} font-semibold text-slate-600`}>{t('dbEnrichment.explorer.example')}</p>
          <pre className={`mt-0.5 overflow-auto rounded-md border border-slate-100 bg-slate-50 p-2 ${TYPE_IDENTIFIER_CLASS} text-slate-700`} dir="ltr">{insight.exampleCall}</pre>
        </div>
      ) : null}
      {insight.probe ? (
        <p className={cn(TYPE_CAPTION_CLASS, insight.probe === 'ok' ? 'text-emerald-700' : 'text-rose-700')}>
          {t(insight.probe === 'ok' ? 'dbEnrichment.explorer.probeOk' : 'dbEnrichment.explorer.probeFailed')}
        </p>
      ) : null}
    </section>
  );
};

type DbEnrichmentObjectDetailProps = {
  dataSourceId: string;
  item: DbEnrichmentKnowledge;
  /** The explorer list, to resolve lineage names to objects. */
  objects: ReadonlyArray<DbEnrichmentObjectSummary>;
  onOpen: (ref: DbEnrichmentObjectRef) => void;
};

/** #112 — everything known about one object, with in-place editing, lineage and "describe again". */
export const DbEnrichmentObjectDetail: React.FC<DbEnrichmentObjectDetailProps> = ({ dataSourceId, item, objects, onOpen }) => {
  const t = useCultureT();
  const editMutation = useEditDbEnrichmentItemMutation(dataSourceId);
  const rerunMutation = useRerunDbEnrichmentObjectMutation(dataSourceId);
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const change = async (itemKind: DbEnrichmentItemKind, itemName: string, action: 'describe' | 'verify', description?: string) => {
    const key = `${itemKind}:${itemName}`;
    setSavingKey(key);
    try {
      await editMutation.mutateAsync({
        objectType: item.objectType,
        objectName: item.objectName,
        itemKind,
        itemName,
        action,
        ...(description !== undefined ? { description } : {}),
      });
      showAppFeedbackToast(t(action === 'verify' ? 'dbEnrichment.explorer.verified' : 'dbEnrichment.explorer.saved'), { type: 'success' });
    } catch (error) {
      showAppFeedbackToast(formatDbEnrichmentError(error), { type: 'error' });
      throw error;
    } finally {
      setSavingKey(null);
    }
  };
  const editable = (itemKind: DbEnrichmentItemKind, itemName: string) => ({
    isSaving: savingKey === `${itemKind}:${itemName}`,
    onSave: (text: string) => change(itemKind, itemName, 'describe', text),
    onVerify: () => change(itemKind, itemName, 'verify'),
  });

  const rerun = async () => {
    try {
      const runId = await rerunMutation.mutateAsync({ objectType: item.objectType, objectName: item.objectName });
      showAppFeedbackToast(
        t('dbEnrichment.explorer.rerunStarted').replace('{id}', String(runId)).replace('{name}', item.objectName),
        { type: 'success' },
      );
    } catch (error) {
      showAppFeedbackToast(formatDbEnrichmentError(error), { type: 'error' });
    }
  };

  return (
    <div className="flex flex-col gap-4" data-testid="db-enrichment-object-detail">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="min-w-0 truncate font-mono text-sm font-semibold text-slate-900" dir="ltr">{item.objectName}</h3>
          <span className={`${TYPE_CAPTION_CLASS} ${TEXT_MUTED_CLASS}`}>{t(OBJECT_TYPE_LABEL_KEY[item.objectType])}</span>
          <span className={`${BADGE_BASE_CLASS} ${ITEM_STATUS_BADGE_CLASS[item.status]}`}>{t(ITEM_STATUS_LABEL_KEY[item.status])}</span>
          <AppButton
            className="ms-auto"
            intent="utility"
            size="sm"
            disabled={rerunMutation.isPending || item.status === 'out-of-scope'}
            title={t('dbEnrichment.explorer.rerunHint')}
            onClick={() => { void rerun(); }}
          >
            <RefreshCw className={cn('h-3.5 w-3.5', rerunMutation.isPending && 'animate-spin')} />
            {t('dbEnrichment.explorer.rerun')}
          </AppButton>
        </div>
        <p className={`mt-1 flex flex-wrap gap-x-3 ${TYPE_CAPTION_CLASS} ${TEXT_MUTED_CLASS}`}>
          {item.rowCount !== null ? <span>{t('dbEnrichment.explorer.rows').replace('{value}', item.rowCount.toLocaleString('en-US'))}</span> : null}
          {item.queryExecutions ? (
            <span title={t('dbEnrichment.explorer.queryExecutionsHint')}>
              {t('dbEnrichment.explorer.queryExecutions').replace('{value}', item.queryExecutions.toLocaleString('en-US'))}
            </span>
          ) : null}
          <span>{t('dbEnrichment.explorer.importance').replace('{value}', formatPercent(item.importance))}</span>
          <span>{t('dbEnrichment.explorer.confidence').replace('{value}', formatPercent(item.tableConfidence ?? null))}</span>
          {item.parentObject ? <span>{t('dbEnrichment.explorer.onTable').replace('{name}', item.parentObject)}</span> : null}
        </p>
        <div className="mt-2">
          <DbEnrichmentEditableText
            testId="db-enrichment-object-purpose"
            text={item.tablePurpose ?? ''}
            status={item.status}
            evidence={item.objectEvidence}
            emptyLabel={t('dbEnrichment.explorer.noPurpose')}
            itemLabel={item.objectName}
            textClassName="text-sm"
            {...editable('OBJECT', '')}
          />
        </div>
        {item.existingComment ? (
          <p className={`mt-1 ${TYPE_CAPTION_CLASS} ${TEXT_MUTED_CLASS}`}>{t('dbEnrichment.explorer.existingComment').replace('{value}', item.existingComment)}</p>
        ) : null}
      </div>

      {item.columns.length > 0 ? (
        <section>
          <h4 className={SECTION_TITLE_CLASS}>{t('dbEnrichment.explorer.columns').replace('{count}', String(item.columns.length))}</h4>
          <table className="mt-1 w-full table-fixed text-xs">
            <tbody className="divide-y divide-slate-100">
              {item.columns.map((column) => (
                <tr key={column.columnName} className="align-top" data-testid={`db-enrichment-column-${column.columnName}`}>
                  <td className="w-1/3 py-1.5 pe-2">
                    <p className={`truncate ${TYPE_IDENTIFIER_CLASS} ${TEXT_STRONG_CLASS}`} dir="ltr" title={column.columnName}>
                      {column.isPrimaryKey ? <KeyRound className="me-1 inline h-3 w-3 text-amber-500" aria-label={t('dbEnrichment.explorer.primaryKey')} /> : null}
                      {column.columnName}
                    </p>
                    <p className={`truncate ${TYPE_IDENTIFIER_CLASS} ${TEXT_SUBTLE_CLASS}`} dir="ltr">{column.dataType ?? ''}</p>
                    {column.status ? (
                      <span className={`${BADGE_BASE_CLASS} ${ITEM_STATUS_BADGE_CLASS[column.status]} mt-1`}>{t(ITEM_STATUS_LABEL_KEY[column.status])}</span>
                    ) : null}
                  </td>
                  <td className="py-1.5">
                    <DbEnrichmentEditableText
                      text={column.meaning}
                      status={column.status}
                      evidence={column.evidence}
                      emptyLabel="—"
                      itemLabel={column.columnName}
                      {...editable('COLUMN', column.columnName)}
                    />
                    <ColumnFacts column={column} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : null}

      {item.parameters.length > 0 ? (
        <section>
          <h4 className={SECTION_TITLE_CLASS}>{t('dbEnrichment.explorer.parameters')}</h4>
          <ul className="mt-1 divide-y divide-slate-100 text-xs">
            {item.parameters.map((parameter) => (
              <li key={parameter.name} className="flex gap-2 py-1.5">
                <div className="w-1/3 min-w-0">
                  <p className={`truncate ${TYPE_IDENTIFIER_CLASS} ${TEXT_STRONG_CLASS}`} dir="ltr">{parameter.name}</p>
                  <p className={`truncate ${TYPE_IDENTIFIER_CLASS} ${TEXT_SUBTLE_CLASS}`} dir="ltr">{parameter.dataType}</p>
                </div>
                <div className="min-w-0 flex-1">
                  <DbEnrichmentEditableText
                    text={parameter.meaning}
                    status={parameter.status}
                    evidence={parameter.evidence}
                    emptyLabel="—"
                    itemLabel={parameter.name}
                    {...editable('PARAMETER', parameter.name)}
                  />
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {item.relations.length > 0 ? (
        <section>
          <h4 className={SECTION_TITLE_CLASS}>{t('dbEnrichment.explorer.relations')}</h4>
          <ul className="mt-1 divide-y divide-slate-100 text-xs">
            {item.relations.map((relation) => {
              const relationName = `${relation.fromColumn}->${relation.toTable}.${relation.toColumn}`;
              return (
                <li key={relationName} className="py-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className={`${TYPE_IDENTIFIER_CLASS} ${TEXT_STRONG_CLASS}`} dir="ltr">{relation.fromColumn} → </span>
                    <button
                      type="button"
                      className={`${TYPE_IDENTIFIER_CLASS} text-violet-700 hover:underline`}
                      dir="ltr"
                      onClick={() => onOpen({ objectType: 'TABLE', objectName: relation.toTable })}
                    >
                      {relation.toTable}.{relation.toColumn}
                    </button>
                    {relation.source === 'inferred' ? (
                      <span
                        className={`${BADGE_BASE_CLASS} border-sky-200 bg-sky-50 text-sky-700`}
                        title={relation.inclusionRatio !== null && relation.inclusionRatio !== undefined
                          ? t('dbEnrichment.explorer.inclusion').replace('{value}', formatPercent(relation.inclusionRatio))
                          : t('dbEnrichment.explorer.noProbe')}
                      >
                        {t('dbEnrichment.explorer.inferredRelation')}
                        {relation.inclusionRatio !== null && relation.inclusionRatio !== undefined ? ` · ${formatPercent(relation.inclusionRatio)}` : ''}
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-1">
                    <DbEnrichmentEditableText
                      text={relation.intent}
                      status={relation.status}
                      evidence={relation.evidence}
                      emptyLabel="—"
                      itemLabel={relationName}
                      {...editable('RELATION', relationName)}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <LineageSection item={item} objects={objects} onOpen={onOpen} />

      {item.definitionInsight ? <DefinitionInsightSection insight={item.definitionInsight} /> : null}

      {item.definition ? (
        <section>
          <h4 className={SECTION_TITLE_CLASS}>{t('dbEnrichment.explorer.definition')}</h4>
          <pre className={`mt-1 max-h-96 overflow-auto rounded-md border border-slate-100 bg-slate-50 p-2 ${TYPE_IDENTIFIER_CLASS} leading-relaxed text-slate-700`} dir="ltr">
            {item.definition}
          </pre>
        </section>
      ) : null}
    </div>
  );
};
