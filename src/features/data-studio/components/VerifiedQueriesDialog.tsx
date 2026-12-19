import React, { useMemo, useState } from 'react';
import { BadgeCheck, Loader2, Pencil, Save, Trash2, X } from 'lucide-react';
import { useCultureT } from '../../../core/culture/CultureContext';
import { formatApiErrorMessage } from '../../../shared/api/client';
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
  ToolbarSearchInput,
  UiInput,
  UiTextarea,
} from '../../../shared/ui';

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

const formatVerifiedAt = (iso: string): string => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toISOString().slice(0, 16).replace('T', ' ');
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
  const listQuery = useVerifiedQueriesQuery({ enabled: open });
  const modelsQuery = useEdgeModelsQuery();
  const updateMutation = useUpdateVerifiedQueryMutation();
  const deleteMutation = useDeleteVerifiedQueryMutation();
  const [search, setSearch] = useState('');
  const [edit, setEdit] = useState<EditForm | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<VerifiedQuery | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const modelNames = useMemo(() => {
    const models = modelsQuery.data ?? [];
    return new Map(models.map((model) => [model.id, model.objectName]));
  }, [modelsQuery.data]);
  const items = useMemo(() => filterVerifiedQueries(listQuery.data ?? [], search), [listQuery.data, search]);

  if (!open) return null;

  const handleSave = async () => {
    if (!edit) return;
    setMessage(null);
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
      setMessage(`${t('dataStudio.verifiedQueries.saveFailed')} ${formatApiErrorMessage(error)}`);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setMessage(null);
    try {
      await deleteMutation.mutateAsync(deleteTarget.id);
      if (edit?.id === deleteTarget.id) setEdit(null);
      setDeleteTarget(null);
    } catch (error) {
      setDeleteTarget(null);
      setMessage(`${t('dataStudio.verifiedQueries.deleteFailed')} ${formatApiErrorMessage(error)}`);
    }
  };

  return (
    <>
      <CreateEditModalShell
        size="lg"
        title={t('dataStudio.verifiedQueries.title')}
        subtitle={t('dataStudio.verifiedQueries.hint')}
        onClose={onClose}
        onBackdropClick={onClose}
        footer={(
          <div className="flex justify-end">
            <AppButton intent="secondary" size="sm" onClick={onClose}>
              <X className="h-3.5 w-3.5" />
              {t('dataStudio.verifiedQueries.close')}
            </AppButton>
          </div>
        )}
      >
        <div className="flex w-full min-w-0 flex-col gap-3">
          <ToolbarSearchInput
            value={search}
            onChange={setSearch}
            placeholder={t('dataStudio.verifiedQueries.search')}
          />
          {message ? <p role="alert" className="text-xs text-rose-600">{message}</p> : null}
          {listQuery.isLoading ? (
            <p className="flex items-center gap-2 text-xs text-slate-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              {t('dataStudio.verifiedQueries.loading')}
            </p>
          ) : listQuery.isError ? (
            <p role="alert" className="text-xs text-rose-600">
              {t('dataStudio.verifiedQueries.loadFailed')} {formatApiErrorMessage(listQuery.error)}
            </p>
          ) : items.length === 0 ? (
            <p className="text-xs text-slate-500">{t('dataStudio.verifiedQueries.empty')}</p>
          ) : (
            <ul className="flex flex-col divide-y divide-slate-100 rounded border border-slate-200" data-testid="verified-queries-list">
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
                      <div className="flex justify-end gap-2">
                        <AppButton intent="secondary" size="sm" onClick={() => setEdit(null)}>
                          <X className="h-3.5 w-3.5" />
                          {t('dataStudio.verifiedQueries.cancel')}
                        </AppButton>
                        <AppButton
                          intent="primary"
                          size="sm"
                          disabled={updateMutation.isPending || !edit.questionText.trim()}
                          onClick={() => { void handleSave(); }}
                        >
                          <Save className="h-3.5 w-3.5" />
                          {t('dataStudio.verifiedQueries.save')}
                        </AppButton>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start gap-2">
                      <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-sm font-medium text-slate-800" dir="auto">{item.question.text}</p>
                        {item.alternateQuestions?.length ? (
                          <p className="break-words text-[11px] text-slate-500" dir="auto">{item.alternateQuestions.join(' · ')}</p>
                        ) : null}
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                          <span
                            className={item.answer.kind === 'sql'
                              ? 'rounded bg-amber-50 px-1.5 py-0.5 font-medium text-amber-700'
                              : 'rounded bg-sky-50 px-1.5 py-0.5 font-medium text-sky-700'}
                          >
                            {item.answer.kind === 'sql' ? t('dataStudio.verifiedQueries.kindSql') : t('dataStudio.verifiedQueries.kindOperation')}
                          </span>
                          <span className="break-all font-mono">{verifiedQueryAnswerLabel(item.answer)}</span>
                          {item.edgeModelIds?.length ? (
                            <span>
                              {t('dataStudio.verifiedQueries.models')}: {item.edgeModelIds.map((id) => modelNames.get(id) ?? id).join(', ')}
                            </span>
                          ) : null}
                          <span>
                            {t('dataStudio.verifiedQueries.verifiedBy')}: {item.verifiedByName ?? `#${item.verifiedBy}`} · {formatVerifiedAt(item.verifiedAt)}
                          </span>
                        </div>
                        {item.note ? <p className="mt-1 break-words text-[11px] text-slate-600" dir="auto">{item.note}</p> : null}
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <AppButton
                          intent="secondary"
                          size="icon-sm"
                          aria-label={t('dataStudio.verifiedQueries.edit')}
                          title={t('dataStudio.verifiedQueries.edit')}
                          onClick={() => { setMessage(null); setEdit(toEditForm(item)); }}
                        >
                          <Pencil className="h-3.5 w-3.5 text-indigo-600" />
                        </AppButton>
                        <AppButton
                          intent="secondary"
                          size="icon-sm"
                          aria-label={t('dataStudio.verifiedQueries.delete')}
                          title={t('dataStudio.verifiedQueries.delete')}
                          onClick={() => setDeleteTarget(item)}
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
          closeOnEscape={!deleteMutation.isPending}
          onClose={deleteMutation.isPending ? () => undefined : () => setDeleteTarget(null)}
          onBackdropClick={deleteMutation.isPending ? () => undefined : () => setDeleteTarget(null)}
          footer={(
            <>
              <AppButton intent="cancel" size="sm" disabled={deleteMutation.isPending} onClick={() => setDeleteTarget(null)}>
                <X className="h-3.5 w-3.5" />
                {t('dataStudio.verifiedQueries.cancel')}
              </AppButton>
              <AppButton intent="destructive" size="sm" disabled={deleteMutation.isPending} onClick={() => { void handleDelete(); }}>
                <Trash2 className="h-3.5 w-3.5" />
                {t('dataStudio.verifiedQueries.delete')}
              </AppButton>
            </>
          )}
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
