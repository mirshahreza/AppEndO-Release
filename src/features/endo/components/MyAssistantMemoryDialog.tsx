import React, { useState } from 'react';
import { Brain, Loader2, MessageSquare, Plus, Trash2, UserRound, X } from 'lucide-react';
import { useCultureT } from '../../../core/culture/CultureContext';
import type { UserMemory, UserMemoryErrorCode } from '../../../shared/api/contracts/ai/userMemory';
import { USER_MEMORY_TEXT_MAX } from '../../../shared/api/contracts/ai/userMemory';
import {
  MyAssistantMemoryError,
  useAddMyAssistantMemoryMutation,
  useClearMyAssistantMemoryMutation,
  useDeleteMyAssistantMemoryMutation,
  useMyAssistantMemoryQuery,
} from '../../../shared/api/queries/myAssistantMemory';
import {
  AppButton,
  ConfirmDialogShell,
  CreateEditModalShell,
  DestructiveConfirmBody,
  FormField,
  QueryErrorPanel,
  UiInput,
} from '../../../shared/ui';
import { cn } from '../../../lib/utils';
import {
  BORDER_DEFAULT_CLASS,
  DIVIDE_SUBTLE_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_STRONG_CLASS,
} from '../../../shared/ui/neutralTones';

/**
 * #31 decision 22 — My assistant memory, opened from the chat panel header: what the assistant
 * remembers about the signed-in user (their own memories only). List, add one, delete one, delete
 * all; deletes ask first. The shared workspace memory for developers is not shown here.
 */

const ERROR_KEYS: Partial<Record<UserMemoryErrorCode, string>> = {
  secret: 'endo.myMemory.error.secret',
  personal: 'endo.myMemory.error.personal',
  limit: 'endo.myMemory.error.limit',
  invalid: 'endo.myMemory.error.invalid',
};

const errorKeyOf = (error: unknown, fallback: string): string => (
  error instanceof MyAssistantMemoryError && error.code ? ERROR_KEYS[error.code] ?? fallback : fallback
);

const formatDate = (iso: string): string => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toISOString().slice(0, 10);
};

type DeleteTarget = { kind: 'one'; item: UserMemory } | { kind: 'all' };

export const MyAssistantMemoryDialog: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  const t = useCultureT();
  const listQuery = useMyAssistantMemoryQuery({ enabled: open });
  const addMutation = useAddMyAssistantMemoryMutation();
  const deleteMutation = useDeleteMyAssistantMemoryMutation();
  const clearMutation = useClearMyAssistantMemoryMutation();
  const [draft, setDraft] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);

  if (!open) return null;

  const items = listQuery.data?.items ?? [];
  const limit = listQuery.data?.limit ?? 0;
  const deleting = deleteMutation.isPending || clearMutation.isPending;

  const handleAdd = async () => {
    const text = draft.trim();
    if (!text || addMutation.isPending) return;
    setMessage(null);
    try {
      await addMutation.mutateAsync(text);
      setDraft('');
    } catch (error) {
      setMessage(t(errorKeyOf(error, 'endo.myMemory.error.addFailed')));
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleteError(null);
    try {
      if (deleteTarget.kind === 'all') {
        await clearMutation.mutateAsync();
      } else {
        await deleteMutation.mutateAsync(deleteTarget.item.id);
      }
      setDeleteTarget(null);
    } catch {
      setDeleteError(t('endo.myMemory.error.deleteFailed'));
    }
  };

  const askDelete = (target: DeleteTarget) => {
    setDeleteError(null);
    setDeleteTarget(target);
  };

  return (
    <>
      <CreateEditModalShell
        size="md"
        ariaLabel={t('endo.myMemory.title')}
        title={(
          <span className="flex items-center gap-2">
            <Brain className="h-4 w-4 shrink-0 text-violet-600" aria-hidden />
            {t('endo.myMemory.title')}
          </span>
        )}
        subtitle={t('endo.myMemory.hint')}
        onClose={onClose}
        onBackdropClick={onClose}
        footer={(
          <>
            <AppButton
              intent="destructive-soft"
              size="sm"
              className="me-auto"
              disabled={items.length === 0 || deleting}
              onClick={() => askDelete({ kind: 'all' })}
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t('endo.myMemory.deleteAll')}
            </AppButton>
            <AppButton intent="cancel" size="sm" onClick={onClose}>
              <X className="h-3.5 w-3.5" />
              {t('endo.myMemory.close')}
            </AppButton>
          </>
        )}
      >
        <div className="flex w-full min-w-0 flex-col gap-3">
          <FormField label={t('endo.myMemory.addLabel')} hint={t('endo.myMemory.addHint')} className="w-full min-w-0">
            <div className="flex w-full min-w-0 items-center gap-2">
              <UiInput
                size="sm"
                aiAssist={false}
                className="block w-full min-w-0"
                value={draft}
                maxLength={USER_MEMORY_TEXT_MAX}
                placeholder={t('endo.myMemory.addPlaceholder')}
                ariaLabel={t('endo.myMemory.addLabel')}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    void handleAdd();
                  }
                }}
              />
              <AppButton
                intent="primary"
                size="sm"
                disabled={addMutation.isPending || !draft.trim()}
                onClick={() => { void handleAdd(); }}
              >
                {addMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                {t('endo.myMemory.add')}
              </AppButton>
            </div>
          </FormField>
          {message ? <p role="alert" className="text-xs text-rose-600">{message}</p> : null}
          {listQuery.isLoading ? (
            <p className={cn('flex items-center gap-2 text-xs', TEXT_MUTED_CLASS)}>
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              {t('endo.myMemory.loading')}
            </p>
          ) : listQuery.isError ? (
            <QueryErrorPanel
              message={t('endo.myMemory.loadFailed')}
              onRetry={() => { void listQuery.refetch(); }}
              isRetrying={listQuery.isFetching}
            />
          ) : items.length === 0 ? (
            <p className={cn('flex items-center gap-2 text-xs', TEXT_MUTED_CLASS)}>
              <Brain className="h-3.5 w-3.5 text-violet-500" aria-hidden />
              {t('endo.myMemory.empty')}
            </p>
          ) : (
            <>
              <p className={cn('text-xs', TEXT_MUTED_CLASS)}>
                {t('endo.myMemory.count').replace('{count}', String(items.length)).replace('{limit}', String(limit))}
              </p>
              <ul className={cn('flex flex-col divide-y rounded border', DIVIDE_SUBTLE_CLASS, BORDER_DEFAULT_CLASS)} data-testid="my-memory-list">
                {items.map((item) => (
                  <li key={item.id} className="flex items-start gap-2 px-3 py-2" data-testid="my-memory-row">
                    {item.source === 'user' ? (
                      <UserRound className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-600" aria-hidden />
                    ) : (
                      <MessageSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-violet-600" aria-hidden />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className={cn('break-words text-sm', TEXT_STRONG_CLASS)} dir="auto">{item.text}</p>
                      <p className={cn('text-xs', TEXT_MUTED_CLASS)}>
                        {item.source === 'user' ? t('endo.myMemory.sourceUser') : t('endo.myMemory.sourceAssistant')}
                        {' · '}
                        <bdi dir="ltr">{formatDate(item.updatedAt)}</bdi>
                      </p>
                    </div>
                    <AppButton
                      intent="secondary"
                      size="icon-sm"
                      aria-label={t('endo.myMemory.deleteNamed').replace('{text}', () => item.text)}
                      title={t('endo.myMemory.delete')}
                      disabled={deleting}
                      onClick={() => askDelete({ kind: 'one', item })}
                    >
                      <Trash2 className="h-3.5 w-3.5 text-rose-600" />
                    </AppButton>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </CreateEditModalShell>
      {deleteTarget ? (
        <ConfirmDialogShell
          size="sm"
          title={deleteTarget.kind === 'all' ? t('endo.myMemory.deleteAllTitle') : t('endo.myMemory.deleteTitle')}
          icon={<Trash2 className="h-4 w-4" />}
          confirmIntent="destructive"
          cancelLabel={t('endo.myMemory.cancel')}
          confirmLabel={deleteTarget.kind === 'all' ? t('endo.myMemory.deleteAll') : t('endo.myMemory.delete')}
          confirmingLabel={t('actions.deleting')}
          isConfirming={deleting}
          error={deleteError}
          onConfirm={() => { void handleDelete(); }}
          onClose={() => setDeleteTarget(null)}
        >
          <DestructiveConfirmBody
            question={deleteTarget.kind === 'all' ? t('endo.myMemory.deleteAllQuestion') : t('endo.myMemory.deleteQuestion')}
            warning={t('endo.myMemory.deleteWarning')}
            {...(deleteTarget.kind === 'one' ? { entityName: deleteTarget.item.text } : {})}
          />
        </ConfirmDialogShell>
      ) : null}
    </>
  );
};
