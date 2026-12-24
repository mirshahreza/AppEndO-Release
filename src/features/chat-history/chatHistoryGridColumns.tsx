import React from 'react';
import { DisplayDate } from '../../core/culture/displayDate';
import { Check, Eye, Trash2 } from 'lucide-react';
import type { TranslationFn } from '../../core/culture/TranslationRuntime';
import { columnCommonKey } from '../../core/culture/translations/cultureKeyHelpers';
import { formatApproxTokensK } from '../../shared/lib/endo/chatTurnTokenUsage';
import { APP_TABLE_GRID_AUDIT_COLUMN_WIDTH } from '../../shared/ui/surfaceClasses';
import type { AiChatSessionAdminSummary } from '../../shared/api/contracts/ai/chatHistoryTypes';
import type { AppTableGridColumnDef } from '../../shared/lib/appTableGridQuery';
import { gridActionsColumnWidthForOverlayLastColumn } from '../../shared/lib/gridRowActions';
import { AppGridRowActions, type GridRowActionItem } from '../../shared/ui/AppGridRowActions';
import {
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
  TEXT_STRONG_CLASS,
  TEXT_SUBTLE_CLASS,
} from '../../shared/ui/neutralTones';

type ChatHistoryGridColumnHandlers = {
  onView: (session: AiChatSessionAdminSummary) => void;
  onDelete: (sessionId: number) => void;
};

/** In / out token totals in thousands; the unit sits on each figure so the value reads on its own. */
const TokenTotals: React.FC<{ session: AiChatSessionAdminSummary; t: TranslationFn }> = ({ session, t }) => {
  if (session.totalInputTokens <= 0 && session.totalOutputTokens <= 0) return <EmptyValue />;
  return (
    <span className="whitespace-nowrap">
      {t('chatHistory.list.tokensIn')}{' '}
      <bdi dir="ltr" className="font-mono tabular-nums">{formatApproxTokensK(session.totalInputTokens)}k</bdi>
      <span aria-hidden="true" className={TEXT_SUBTLE_CLASS}> · </span>
      {t('chatHistory.list.tokensOut')}{' '}
      <bdi dir="ltr" className="font-mono tabular-nums">{formatApproxTokensK(session.totalOutputTokens)}k</bdi>
    </span>
  );
};

const EmptyValue: React.FC = () => <span className={TEXT_SUBTLE_CLASS}>—</span>;

/** Row actions shared by the table cell and the phone card footer. */
export function chatHistoryRowActions(
  session: AiChatSessionAdminSummary,
  handlers: ChatHistoryGridColumnHandlers,
  t: TranslationFn,
): GridRowActionItem[] {
  return [
    {
      id: 'view',
      label: t('actions.viewChatSession'),
      icon: <Eye className="h-3.5 w-3.5" aria-hidden="true" />,
      intent: 'view',
      cardLabeled: true,
      onClick: () => handlers.onView(session),
    },
    {
      id: 'delete',
      label: t('actions.deleteChatSession'),
      icon: <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />,
      intent: 'delete',
      onClick: () => handlers.onDelete(session.id),
    },
  ];
}

export function createChatHistoryGridColumns(
  handlers: ChatHistoryGridColumnHandlers,
  t: TranslationFn,
): AppTableGridColumnDef<AiChatSessionAdminSummary>[] {
  return [
    {
      id: 'id',
      label: t(columnCommonKey('rowNumber')),
      width: 48,
      headerClassName: 'text-start',
      cellClassName: `text-start font-mono text-xs tabular-nums ${TEXT_MUTED_CLASS}`,
      renderCell: (session) => session.id,
      sort: false,
      filter: false,
      card: { role: 'hidden' },
    },
    {
      id: 'title',
      label: t(columnCommonKey('title')),
      minWidth: 160,
      headerClassName: 'text-start',
      cellClassName: `text-start font-semibold ${TEXT_STRONG_CLASS}`,
      card: { role: 'title' },
      renderCell: (session) => (
        <span className="block max-w-full truncate" title={session.title}>
          {session.title}
        </span>
      ),
      sort: false,
      filter: false,
    },
    {
      id: 'username',
      label: t(columnCommonKey('user')),
      headerClassName: 'text-start',
      width: 112,
      cellClassName: `text-start ${TEXT_SECONDARY_CLASS}`,
      card: { role: 'subtitle' },
      renderCell: (session) => (
        <span dir="ltr" title={session.username} className="inline-block max-w-full truncate align-bottom">{session.username}</span>
      ),
      sort: false,
      filter: false,
    },
    {
      id: 'model_id',
      label: t(columnCommonKey('model')),
      headerClassName: 'text-start',
      width: 120,
      cellClassName: `text-start font-mono text-xs ${TEXT_MUTED_CLASS}`,
      card: { role: 'field', label: t(columnCommonKey('model')) },
      renderCell: (session) => (session.modelId
        ? <span dir="ltr" title={session.modelId} className="inline-block max-w-full truncate align-bottom">{session.modelId}</span>
        : <EmptyValue />),
      sort: false,
      filter: false,
    },
    {
      id: 'message_count',
      label: t(columnCommonKey('messages')),
      headerClassName: 'text-start',
      cellClassName: `text-start font-mono text-xs tabular-nums ${TEXT_DEFAULT_CLASS}`,
      width: 104,
      card: { role: 'field', label: t(columnCommonKey('messages')) },
      renderCell: (session) => session.messageCount,
      sort: false,
      filter: false,
    },
    {
      id: 'token_usage',
      label: t(columnCommonKey('tokenUsage')),
      headerClassName: 'text-start',
      cellClassName: `text-start text-xs ${TEXT_MUTED_CLASS}`,
      width: 184,
      card: { role: 'field', label: t(columnCommonKey('tokenUsage')) },
      renderCell: (session) => <TokenTotals session={session} t={t} />,
      sort: false,
      filter: false,
    },
    {
      id: 'user_deleted',
      label: t('chatHistory.list.deleted'),
      headerClassName: 'text-center',
      cellClassName: 'text-center',
      width: 72,
      card: { role: 'field', label: t(columnCommonKey('userDeleted')), phoneRole: 'hidden' },
      renderCell: (session) => (
        session.userDeleted ? (
          <span className="inline-flex align-middle" title={t('grid.hint.chatHistory.deletedByUser')}>
            <Check className="h-4 w-4 text-emerald-600" aria-label={t('grid.hint.chatHistory.deletedByUser')} />
          </span>
        ) : null
      ),
      sort: false,
      filter: false,
    },
    {
      id: 'updated_at',
      label: t(columnCommonKey('updated')),
      headerClassName: 'text-center',
      cellClassName: `text-center font-mono text-xs tabular-nums ${TEXT_MUTED_CLASS}`,
      width: APP_TABLE_GRID_AUDIT_COLUMN_WIDTH,
      card: { role: 'meta', label: t(columnCommonKey('updated')), priority: 20 },
      renderCell: (session) => <DisplayDate value={session.updatedAt} />,
      sort: false,
      filter: false,
    },
    {
      id: 'actions',
      label: '',
      layout: { hideable: false, resizable: false },
      width: gridActionsColumnWidthForOverlayLastColumn(2),
      card: { role: 'actions' },
      renderCell: (session) => <AppGridRowActions actions={chatHistoryRowActions(session, handlers, t)} align="end" />,
      sort: false,
      filter: false,
    },
  ];
}
