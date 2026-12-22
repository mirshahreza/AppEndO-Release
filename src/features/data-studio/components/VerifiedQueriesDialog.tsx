import React, { useMemo, useState } from 'react';
import { BadgeCheck, Loader2, Pencil, Save, Trash2, X } from 'lucide-react';
import { useCultureT, useOptionalCulture } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import type { VerifiedQuery } from '../../../shared/api/contracts/verified-queries';
import { verifiedQueryAnswerLabel } from '../../../shared/api/contracts/verified-queries';
import { useEdgeModelsQuery } from '../../../shared/api/queries/data-api';
import {
  useDeleteVerifiedQueryMutation,
  useUpdateVerifiedQueryMutation,
  useVerifiedQueriesQuery,
} from '../../../shared/api/queries/verifiedQueries';
import {
  AppButton,
  ConfirmDialogShell,
  CreateEditModalShell,
  DestructiveConfirmBody,
  FormField,
  QueryErrorPanel,
  SectionEmptyState,
  ToolbarSearchInput,
  UiInput,
  UiTextarea,
} from '../../../shared/ui';
import {
  BORDER_DEFAULT_CLASS,
  DIVIDE_SUBTLE_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
  TEXT_STRONG_CLASS,
} from '../../../shared/ui/neutralTones';
import { DialogErrorText, DialogHeaderTitle, ignoreClose } from './DialogParts';
import { formatActionError } from '../lib/dialogMessage';

/**
 * #31 decision 16 — the verified-query library in Data Studio: questions saved from the chat with
 * how they were answered. Edit rewords the question, its alternates or the note; the answer itself
 * is never edited (save the question again from the chat). Admins and developers only (the routes).
 */

const FIELD_CLASS = 'w-full min-w-0';

type EditForm = { id: number; questionText: string; alternates: string; note: string };

const toEditForm = (item: VerifiedQuery): EditForm => ({
  id: item.id,
  questionText: item.question.text,
  alternates: (item.alternateQuestions ?? []).join('\n'),
  note: item.note ?? '',
});

const formatVerifiedAt = (iso: string, locale: string): string => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
};

/** Rows whose question, alternates, answer or note contain the text (case-insensitive). */
export const filterVerifiedQueries = (items: readonly VerifiedQuery[], search: string): VerifiedQuery[] => {
  const needle = search.trim().toLowerCase();
  if (!needle) return [...items];
  return items.filter((item) => [
    item.question.text,
    ...(item.alternateQuestions ?? []),
    verifiedQueryAnswerLabel(item.answer),
    item.answer.kind === 'sql' ? item.answer.sql : '',
    item.note ?? '',
  ].some((text) => text.toLowerCase().includes(needle)));
};

export const VerifiedQueriesDialog: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const t = useCultureT();
  const locale = useOptionalCulture()?.locale ?? 'en-US';
  const listQuery = useVerifiedQueriesQuery({ enabled: open });
  const modelsQuery = useEdgeModelsQuery();
  const updateMutation = useUpdateVerifiedQueryMutation();
  const deleteMutation = useDeleteVerifiedQueryMutation();
  const [search, setSearch] = useState('');
  const [edit, setEdit] = useState<EditForm | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<VerifiedQuery | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const modelNames = useMemo(() => {
    const models = modelsQuery.data ?? [];
    return new Map(models.map((model) => [model.id, model.objectName]));
  }, [modelsQuery.data]);
  const items = useMemo(() => filterVerifiedQueries(listQuery.data ?? [], search), [listQuery.data, search]);

  if (!open) return null;

  const handleSave = async () => {
    if (!edit || updateMutation.isPending) return;
    setSaveError(null);
    try {
      await updateMutation.mutateAsync({
        id: edit.id,
        input: {
          questionText: edit.questionText.trim(),
          alternateQuestions: edit.alternates.split('\n').map((line) => line.trim()).filter(Boolean),
          note: edit.note.trim() || null,
        },
      });
      setEdit(null);
    } catch (error) {
      setSaveError(formatActionError(error, t, 'dataStudio.verifiedQueries.saveFailed'));
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || deleteMutation.isPending) return;
    setDeleteError(null);
    try {
      await deleteMutation.mutateAsync(deleteTarget.id);
      if (edit?.id === deleteTarget.id) setEdit(null);
      setDeleteTarget(null);
    } catch (error) {
      setDeleteError(formatActionError(error, t, 'dataStudio.verifiedQueries.deleteFailed'));
    }
  };

  const isSaving = updateMutation.isPending;
  const closeDialog = isSaving ? ignoreClose : onClose;
  const title = t('dataStudio.verifiedQueries.title');

  return (
    <>
      <CreateEditModalShell
        size="lg"
        ariaLabel={title}
        title={<DialogHeaderTitle icon={BadgeCheck} iconClassName="text-emerald-600" title={title} />}
        subtitle={t('dataStudio.verifiedQueries.hint')}
        showCloseButton={!isSaving}
        closeOnEscape={!isSaving && !deleteTarget}
        onClose={closeDialog}
        onBackdropClick={closeDialog}
        footer={(
          <AppButton intent="cancel" size="sm" disabled={isSaving} onClick={onClose}>
            <X className="h-3.5 w-3.5" />
            {t('dataStudio.verifiedQueries.close')}
          </AppButton>
        )}
      >
        <div className="flex w-full min-w-0 flex-col gap-3">
          <ToolbarSearchInput
            value={search}
            onChange={setSearch}
            placeholder={t('dataStudio.verifiedQueries.search')}
          />
          {listQuery.isLoading ? (
            <p role="status" className={cn('flex items-center gap-2 text-xs', TEXT_MUTED_CLASS)}>
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              {t('dataStudio.verifiedQueries.loading')}
            </p>
          ) : listQuery.isError ? (
            <QueryErrorPanel
              message={formatActionError(listQuery.error, t, 'dataStudio.verifiedQueries.loadFailed')}
              onRetry={() => { void listQuery.refetch(); }}
              isRetrying={listQuery.isFetching}
            />
          ) : items.length === 0 ? (
            <SectionEmptyState>
              {t(search.trim() ? 'dataStudio.verifiedQueries.emptyFiltered' : 'dataStudio.verifiedQueries.empty')}
            </SectionEmptyState>
          ) : (
            <ul
              className={cn('flex flex-col divide-y rounded-lg border', DIVIDE_SUBTLE_CLASS, BORDER_DEFAULT_CLASS)}
              data-testid="verified-queries-list"
            >
              {items.map((item) => (
                <li key={item.id} className="flex flex-col gap-1.5 px-3 py-2" data-testid="verified-query-row">
                  {edit?.id === item.id ? (
                    <div className="flex flex-col gap-2">
                      <FormField label={t('dataStudio.verifiedQueries.question')} className={FIELD_CLASS}>
                        <UiInput
                          size="sm"
                          aiAssist={false}
                          className="block w-full min-w-0"
                          value={edit.questionText}
                          onChange={(event) => setEdit({ ...edit, questionText: event.target.value })}
                          ariaLabel={t('dataStudio.verifiedQueries.question')}
                        />
                      </FormField>
                      <FormField
                        label={t('dataStudio.verifiedQueries.alternates')}
                        hint={t('dataStudio.verifiedQueries.alternatesHint')}
                        className={FIELD_CLASS}
                      >
                        <UiTextarea
                          size="sm"
                          aiAssist={false}
                          rows={3}
                          className="block w-full min-w-0 resize-none"
                          value={edit.alternates}
                          onChange={(event) => setEdit({ ...edit, alternates: event.target.value })}
                          ariaLabel={t('dataStudio.verifiedQueries.alternates')}
                        />
                      </FormField>
                      <FormField label={t('dataStudio.verifiedQueries.note')} className={FIELD_CLASS}>
                        <UiTextarea
                          size="sm"
                          aiAssist={false}
                          rows={2}
                          className="block w-full min-w-0 resize-none"
                          value={edit.note}
                          onChange={(event) => setEdit({ ...edit, note: event.target.value })}
                          ariaLabel={t('dataStudio.verifiedQueries.note')}
                        />
                      </FormField>
                      {saveError ? <DialogErrorText>{saveError}</DialogErrorText> : null}
                      <div className="flex justify-end gap-2">
                        <AppButton intent="cancel" size="sm" disabled={isSaving} onClick={() => { setSaveError(null); setEdit(null); }}>
                          <X className="h-3.5 w-3.5" />
                          {t('dataStudio.verifiedQueries.cancel')}
                        </AppButton>
                        <AppButton
                          intent="primary"
                          size="sm"
                          disabled={isSaving || !edit.questionText.trim()}
                          onClick={() => { void handleSave(); }}
                        >
                          {isSaving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                          {t(isSaving ? 'actions.saving' : 'dataStudio.verifiedQueries.save')}
                        </AppButton>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start gap-2">
                      <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
                      <div className="min-w-0 flex-1">
                        <p className={cn('break-words text-sm font-semibold', TEXT_STRONG_CLASS)} dir="auto">{item.question.text}</p>
                        {item.alternateQuestions?.length ? (
                          <p className={cn('break-words text-xs', TEXT_MUTED_CLASS)} dir="auto">{item.alternateQuestions.join(' · ')}</p>
                        ) : null}
                        <div className={cn('mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs', TEXT_MUTED_CLASS)}>
                          <span
                            className={item.answer.kind === 'sql'
                              ? 'rounded bg-amber-50 px-1.5 py-0.5 font-semibold text-amber-700'
                              : 'rounded bg-sky-50 px-1.5 py-0.5 font-semibold text-sky-700'}
                          >
                            {item.answer.kind === 'sql' ? t('dataStudio.verifiedQueries.kindSql') : t('dataStudio.verifiedQueries.kindOperation')}
                          </span>
                          <bdi className="break-all font-mono">{verifiedQueryAnswerLabel(item.answer)}</bdi>
                          {item.edgeModelIds?.length ? (
                            <span>
                              {t('dataStudio.verifiedQueries.models')}: <bdi className="font-mono">{item.edgeModelIds.map((id) => modelNames.get(id) ?? id).join(', ')}</bdi>
                            </span>
                          ) : null}
                          <span>
                            {t('dataStudio.verifiedQueries.verifiedBy')}: <bdi>{item.verifiedByName ?? `#${item.verifiedBy}`}</bdi> · {formatVerifiedAt(item.verifiedAt, locale)}
                          </span>
                        </div>
                        {item.note ? <p className={cn('mt-1 break-words text-xs', TEXT_SECONDARY_CLASS)} dir="auto">{item.note}</p> : null}
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <AppButton
                          intent="secondary"
                          size="icon-sm"
                          aria-label={t('dataStudio.verifiedQueries.edit')}
                          title={t('dataStudio.verifiedQueries.edit')}
                          disabled={isSaving}
                          onClick={() => { setSaveError(null); setEdit(toEditForm(item)); }}
                        >
                          <Pencil className="h-3.5 w-3.5 text-indigo-600" />
                        </AppButton>
                        <AppButton
                          intent="secondary"
                          size="icon-sm"
                          aria-label={t('dataStudio.verifiedQueries.delete')}
                          title={t('dataStudio.verifiedQueries.delete')}
                          disabled={isSaving}
                          onClick={() => { setDeleteError(null); setDeleteTarget(item); }}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                        </AppButton>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </CreateEditModalShell>
      {deleteTarget ? (
        <ConfirmDialogShell
          size="sm"
          title={t('dataStudio.verifiedQueries.deleteTitle')}
          icon={<Trash2 className="h-4 w-4" />}
          confirmIntent="destructive"
          confirmLabel={t('dataStudio.verifiedQueries.delete')}
          confirmIcon={<Trash2 className="h-3.5 w-3.5" />}
          isConfirming={deleteMutation.isPending}
          confirmingLabel={t('actions.deleting')}
          error={deleteError}
          onClose={() => setDeleteTarget(null)}
          onConfirm={() => { void handleDelete(); }}
        >
          <DestructiveConfirmBody
            question={t('dataStudio.verifiedQueries.deleteQuestion')}
            warning={t('dataStudio.verifiedQueries.deleteWarning')}
            entityName={deleteTarget.question.text}
            entityDetail={verifiedQueryAnswerLabel(deleteTarget.answer)}
          />
        </ConfirmDialogShell>
      ) : null}
    </>
  );
};
