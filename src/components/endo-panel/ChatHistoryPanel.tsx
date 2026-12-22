import {
    Download,
    History,
    Loader2,
    Search,
    Trash2
} from 'lucide-react';
import React, { useMemo } from 'react';
import { useCultureT } from '../../core/culture/CultureContext';
import type { TranslationFn } from '../../core/culture/TranslationRuntime';
import { cn } from '../../lib/utils';
import type { AiChatSessionSummary } from '../../shared/api/contracts/ai/chatHistoryTypes';
import type { ChatExportFormat } from '../../shared/api/contracts/ai/chatExport';
import { ConfirmDialogShell, DestructiveConfirmBody, UiInput } from '../../shared/ui';
import { AppButton } from '../../shared/ui/AppButton';
import {
    ICON_ACTION_BUTTON_BASE_CLASS,
    ICON_ACTION_DELETE_CLASS,
    ICON_ACTION_VIEW_CLASS
} from '../../shared/ui/surfaceClasses';
import { AI_PANEL_BORDER_CLASS, AI_PANEL_DIALOG_BACKDROP_CLASS, AI_PANEL_SUBBAR_SURFACE_CLASS, AI_PANEL_SURFACE_CLASS, formatChatDate, withCultureVars } from './endoPanelChrome';
import { formatApproxTurnTokensK } from './endoPanelTokens';

export const ChatHistoryDeleteConfirmModal: React.FC<{
  session: { id: number; title: string } | null;
  isDeleting?: boolean;
  error?: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}> = ({
  session,
  isDeleting = false,
  error = null,
  onCancel,
  onConfirm,
}) => {
  const t = useCultureT();
  if (!session) return null;

  return (
    <ConfirmDialogShell
      size="md"
      title={t('endo.chat.delete.title')}
      icon={<Trash2 className="h-4 w-4" />}
      backdropClassName={AI_PANEL_DIALOG_BACKDROP_CLASS}
      onClose={onCancel}
      onConfirm={onConfirm}
      confirmLabel={t('endo.chat.delete.title')}
      confirmingLabel={t('actions.deleting')}
      isConfirming={isDeleting}
      error={error}
    >
      <DestructiveConfirmBody
        question={t('endo.chat.delete.question')}
        entityName={session.title}
      />
    </ConfirmDialogShell>
  );
};

/** #31 decision 27 — asks before every chat of the user is deleted for good. */
export const ChatHistoryDeleteAllConfirmModal: React.FC<{
  open: boolean;
  isDeleting?: boolean;
  error?: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}> = ({
  open,
  isDeleting = false,
  error = null,
  onCancel,
  onConfirm,
}) => {
  const t = useCultureT();
  if (!open) return null;

  return (
    <ConfirmDialogShell
      size="md"
      title={t('endo.chat.deleteAll.title')}
      icon={<Trash2 className="h-4 w-4" />}
      backdropClassName={AI_PANEL_DIALOG_BACKDROP_CLASS}
      onClose={onCancel}
      onConfirm={onConfirm}
      confirmLabel={t('endo.chat.deleteAll.title')}
      confirmingLabel={t('actions.deleting')}
      isConfirming={isDeleting}
      error={error}
    >
      <DestructiveConfirmBody question={t('endo.chat.deleteAll.question')} />
    </ConfirmDialogShell>
  );
};

export const formatChatHistoryTokenTotals = (
  session: Pick<AiChatSessionSummary, 'totalInputTokens' | 'totalOutputTokens'>,
  t: TranslationFn,
): string | null => {
  const { totalInputTokens, totalOutputTokens } = session;
  if (totalInputTokens <= 0 && totalOutputTokens <= 0) return null;

  return withCultureVars(t('endo.chat.history.tokenTotals'), {
    input: formatApproxTurnTokensK(totalInputTokens),
    output: formatApproxTurnTokensK(totalOutputTokens),
  });
};

export const ChatHistoryPanel: React.FC<{
  items: AiChatSessionSummary[];
  activeSessionId: number | null;
  filterQuery: string;
  onFilterQueryChange: (value: string) => void;
  isLoading: boolean;
  isLoadingSession: boolean;
  deletePendingId: number | null;
  onSelectSession: (sessionId: number) => void;
  onRequestDelete: (session: { id: number; title: string }) => void;
  /** #31 decision 27 — downloads one chat (sessionId) or all of them. */
  onExport: (format: ChatExportFormat, sessionId?: number) => void;
  onRequestDeleteAll: () => void;
  isDeletingAll: boolean;
  onClose: () => void;
}> = ({
  items,
  activeSessionId,
  filterQuery,
  onFilterQueryChange,
  isLoading,
  isLoadingSession,
  deletePendingId,
  onSelectSession,
  onRequestDelete,
  onExport,
  onRequestDeleteAll,
  isDeletingAll,
  onClose,
}) => {
  const t = useCultureT();
  const filteredItems = useMemo(() => {
    const query = filterQuery.trim().toLowerCase();
    if (!query) return items;

    return items.filter((session) =>
      session.title.toLowerCase().includes(query)
      || (session.modelId?.toLowerCase().includes(query) ?? false),
    );
  }, [filterQuery, items]);

  return (
    <aside className={cn('flex min-h-0 min-w-0 flex-1 flex-col', AI_PANEL_BORDER_CLASS, AI_PANEL_SURFACE_CLASS)}>
      <div className={cn('flex h-10 shrink-0 items-center justify-between border-b px-3', AI_PANEL_BORDER_CLASS, AI_PANEL_SUBBAR_SURFACE_CLASS)}>
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
          <History className="h-3.5 w-3.5" />
          {t('endo.chat.history.title')}
        </div>
        <AppButton
          closeIcon
          onPointerDown={(event) => event.stopPropagation()}
          onClick={onClose}
          aria-label={t('endo.chat.history.closeAria')}
        />
      </div>

      <div className={cn('shrink-0 border-b px-3 py-2', AI_PANEL_BORDER_CLASS)}>
        <UiInput
          size="sm"
          aiAssist={false}
          value={filterQuery}
          onChange={(event) => onFilterQueryChange(event.target.value)}
          placeholder={t('endo.chat.history.filterPlaceholder')}
          ariaLabel={t('endo.chat.history.filterAria')}
          className="h-8"
          startContent={<Search className="h-3.5 w-3.5 text-slate-400" />}
        />
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <AppButton
            intent="secondary"
            size="sm"
            disabled={items.length === 0}
            onClick={() => onExport('json')}
          >
            <Download className="h-3.5 w-3.5" />
            {t('endo.chat.history.exportJson')}
          </AppButton>
          <AppButton
            intent="secondary"
            size="sm"
            disabled={items.length === 0}
            onClick={() => onExport('md')}
          >
            <Download className="h-3.5 w-3.5" />
            {t('endo.chat.history.exportMarkdown')}
          </AppButton>
          <AppButton
            intent="destructive-soft"
            size="sm"
            disabled={items.length === 0 || isDeletingAll || Boolean(deletePendingId)}
            onClick={onRequestDeleteAll}
          >
            {isDeletingAll ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
            {t('endo.chat.history.deleteAll')}
          </AppButton>
        </div>
      </div>

      <div className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto py-1 select-text">
        {isLoading ? (
          <div className="px-3 py-2 text-xs text-slate-500">{t('endo.chat.history.loading')}</div>
        ) : filteredItems.length === 0 ? (
          <div className="px-3 py-2 text-xs text-slate-500">
            {filterQuery.trim() ? t('endo.chat.history.noFilterMatch') : t('endo.chat.history.empty')}
          </div>
        ) : (
          filteredItems.map((session) => {
            const isActive = session.id === activeSessionId;
            const isDeleting = deletePendingId === session.id;
            const tokenTotalsLabel = formatChatHistoryTokenTotals(session, t);
            const messageCountLabel = session.messageCount === 1
              ? t('endo.chat.history.messageCount').replace('{count}', String(session.messageCount))
              : t('endo.chat.history.messageCountPlural').replace('{count}', String(session.messageCount));

            return (
              <div
                key={session.id}
                className={cn(
                  'group flex items-center gap-0.5 px-1',
                  isActive && 'bg-indigo-50',
                )}
              >
                <button
                  type="button"
                  className={cn(
                    'min-w-0 flex-1 rounded px-2 py-2.5 text-left transition-colors hover:bg-slate-50',
                    isActive && 'text-indigo-700 hover:bg-indigo-50',
                  )}
                  disabled={Boolean(deletePendingId) || isLoadingSession}
                  onClick={() => onSelectSession(session.id)}
                >
                  <span className="block w-full text-sm font-medium leading-snug break-words">{session.title}</span>
                  <span className="mt-0.5 block text-[11px] text-slate-400">
                    {formatChatDate(session.updatedAt)}
                    {' · '}
                    {messageCountLabel}
                    {tokenTotalsLabel ? (
                      <>
                        {' · '}
                        {tokenTotalsLabel}
                      </>
                    ) : null}
                    {session.modelId ? ` · ${session.modelId}` : ''}
                  </span>
                </button>
                <button
                  type="button"
                  className={cn(ICON_ACTION_BUTTON_BASE_CLASS, 'h-7 w-7 shrink-0', ICON_ACTION_VIEW_CLASS)}
                  aria-label={withCultureVars(t('endo.chat.history.exportAria'), { title: session.title })}
                  title={withCultureVars(t('endo.chat.history.exportAria'), { title: session.title })}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={() => onExport('md', session.id)}
                >
                  <Download className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  className={cn(ICON_ACTION_BUTTON_BASE_CLASS, 'h-7 w-7 shrink-0', ICON_ACTION_DELETE_CLASS)}
                  aria-label={withCultureVars(t('endo.chat.history.deleteAria'), { title: session.title })}
                  disabled={Boolean(deletePendingId)}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={() => onRequestDelete({ id: session.id, title: session.title })}
                >
                  {isDeleting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
};
