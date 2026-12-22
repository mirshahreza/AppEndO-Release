import React from 'react';
import { Ban, Eye, MessageSquareReply } from 'lucide-react';
import type { DbEnrichmentQuestion, DbEnrichmentQuestionKind } from '../../../shared/api/contracts/db-enrichment';
import { AppButton } from '../../../shared/ui/AppButton';
import { TEXT_STRONG_CLASS } from '../../../shared/ui';
import { AppGridRowActions, type GridRowActionItem } from '../../../shared/ui/AppGridRowActions';
import type { AppTableGridColumnDef } from '../../../shared/lib/appTableGridQuery';
import { gridActionsColumnWidth } from '../../../shared/lib/gridRowActions';

export type EnrichmentQuestionSortField = 'objectName' | 'kind' | 'createdAt';

type TranslateFn = (key: string) => string;

const identityTranslate: TranslateFn = (key) => key;

export const ENRICHMENT_QUESTION_SORT_OPTIONS: ReadonlyArray<{ value: EnrichmentQuestionSortField; labelKey: string }> = [
  { value: 'createdAt', labelKey: 'dbEnrichment.questions.sort.created' },
  { value: 'objectName', labelKey: 'dbEnrichment.questions.column.object' },
  { value: 'kind', labelKey: 'dbEnrichment.questions.column.kind' },
];

export const ENRICHMENT_QUESTION_KIND_LABEL_KEY: Record<DbEnrichmentQuestionKind, string> = {
  column_meaning: 'dbEnrichment.questions.kind.columnMeaning',
  value_glossary: 'dbEnrichment.questions.kind.valueGlossary',
  relation_intent: 'dbEnrichment.questions.kind.relationIntent',
  table_purpose: 'dbEnrichment.questions.kind.tablePurpose',
};

const STATUS_LABEL_KEY: Record<DbEnrichmentQuestion['status'], string> = {
  open: 'dbEnrichment.questions.status.open',
  answered: 'dbEnrichment.questions.status.answered',
  dismissed: 'dbEnrichment.questions.status.dismissed',
};

const STATUS_BADGE_CLASS: Record<DbEnrichmentQuestion['status'], string> = {
  open: 'border-amber-200 bg-amber-50 text-amber-800',
  answered: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  dismissed: 'border-slate-200 bg-slate-100 text-slate-600',
};

const ACTIONS_COLUMN_WIDTH = gridActionsColumnWidth(1);

type EnrichmentQuestionGridHandlers = {
  onAnswer: (question: DbEnrichmentQuestion) => void;
  onView: (question: DbEnrichmentQuestion) => void;
  onDismiss: (question: DbEnrichmentQuestion) => void;
};

const hasInlineAnswerActions = (row: DbEnrichmentQuestion): boolean => (
  row.status === 'open' && !row.answer?.trim()
);

export function createEnrichmentQuestionRowActions(
  row: DbEnrichmentQuestion,
  handlers: EnrichmentQuestionGridHandlers,
  t: TranslateFn = identityTranslate,
): GridRowActionItem[] {
  if (hasInlineAnswerActions(row)) {
    return [];
  }

  return [
    {
      id: 'view',
      label: t('dbEnrichment.questions.view'),
      icon: <Eye className="h-3.5 w-3.5" />,
      intent: 'view',
      onClick: () => handlers.onView(row),
    },
  ];
}

export function createEnrichmentQuestionGridColumns(
  handlers: EnrichmentQuestionGridHandlers,
  t: TranslateFn = identityTranslate,
): AppTableGridColumnDef<DbEnrichmentQuestion>[] {
  return [
    {
      id: 'question',
      label: t('dbEnrichment.questions.column.question'),
      wrap: true,
      cellClassName: 'align-top',
      card: { role: 'title' },
      sort: false,
      renderCell: (row) => (
        <span className={`text-xs font-semibold leading-5 ${TEXT_STRONG_CLASS}`}>{row.question}</span>
      ),
    },
    {
      id: 'objectName',
      label: t('dbEnrichment.questions.column.object'),
      width: 180,
      card: { role: 'subtitle' },
      sort: { mode: 'client' },
      getSortValue: (row) => row.objectName,
      renderCell: (row) => (
        <span className="font-mono text-xs text-slate-600" title={row.objectType}>
          {row.objectName}
        </span>
      ),
    },
    {
      id: 'columnName',
      label: t('dbEnrichment.questions.column.column'),
      width: 140,
      card: { role: 'field', label: t('dbEnrichment.questions.column.column') },
      renderCell: (row) => (
        <span className="font-mono text-xs text-slate-600">{row.columnName ?? '—'}</span>
      ),
    },
    {
      id: 'kind',
      label: t('dbEnrichment.questions.column.kind'),
      width: 140,
      card: { role: 'field', label: t('dbEnrichment.questions.column.kind') },
      sort: { mode: 'client' },
      getSortValue: (row) => row.kind,
      renderCell: (row) => (
        <span className="text-xs text-slate-600">{t(ENRICHMENT_QUESTION_KIND_LABEL_KEY[row.kind])}</span>
      ),
    },
    {
      id: 'status',
      label: t('dbEnrichment.questions.column.status'),
      width: 110,
      cellClassName: 'text-center',
      headerClassName: 'text-center [&>div]:justify-center',
      card: { role: 'field', label: t('dbEnrichment.questions.column.status') },
      sort: false,
      renderCell: (row) => (
        <span className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-semibold capitalize ${STATUS_BADGE_CLASS[row.status]}`}>
          {t(STATUS_LABEL_KEY[row.status])}
        </span>
      ),
    },
    {
      id: 'answer',
      label: t('dbEnrichment.questions.column.answer'),
      wrap: true,
      card: { role: 'field', label: t('dbEnrichment.questions.column.answer') },
      renderCell: (row) => {
        if (hasInlineAnswerActions(row)) {
          return (
            <div className="flex flex-wrap items-center gap-1.5">
              <AppButton
                type="button"
                intent="secondary"
                size="sm"
                aria-label={t('dbEnrichment.questions.column.answer')}
                onClick={(event) => {
                  event.stopPropagation();
                  handlers.onAnswer(row);
                }}
              >
                <MessageSquareReply className="h-3.5 w-3.5" />
                {t('dbEnrichment.questions.column.answer')}
              </AppButton>
              <AppButton
                type="button"
                intent="destructive-soft"
                size="sm"
                aria-label={t('dbEnrichment.questions.dismiss')}
                onClick={(event) => {
                  event.stopPropagation();
                  handlers.onDismiss(row);
                }}
              >
                <Ban className="h-3.5 w-3.5" />
                {t('dbEnrichment.questions.dismiss')}
              </AppButton>
            </div>
          );
        }

        return (
          <span className="text-xs leading-5 text-slate-600">{row.answer ?? '—'}</span>
        );
      },
    },
    {
      id: 'actions',
      label: '',
      width: ACTIONS_COLUMN_WIDTH,
      layout: { hideable: false },
      filter: false,
      sort: false,
      card: { role: 'actions' },
      renderCell: (row) => (
        <AppGridRowActions actions={createEnrichmentQuestionRowActions(row, handlers, t)} />
      ),
    },
  ];
}
