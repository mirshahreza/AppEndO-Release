import React, { useMemo, useRef } from 'react';
import { DisplayDate } from '../../../core/culture/displayDate';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Loader2, MessageSquare, X } from 'lucide-react';
import { useOptionalCulture, useOptionalCultureT } from '../../../core/culture/CultureContext';
import { cn } from '../../../lib/utils';
import { CREATE_EDIT_MODAL_CONTENT_HEIGHT_CLASS } from '../../../shared/ui/surfaceClasses';
import type { AiChatSessionAdminDetail } from '../../../shared/api/contracts/ai/chatHistoryTypes';
import { AppButton, QueryErrorPanel } from '../../../shared/ui';
import { CreateEditModalShell } from '../../../shared/ui/CreateEditModalShell';
import { ChatMessageAttachments } from '../../../shared/ui/ChatMessageAttachments';
import { ChatMessageContent } from '../../../shared/ui/ChatMessageContent';
import { collectChatImageGallery } from '../../../shared/ui/chatImageGallery';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import {
  BORDER_DEFAULT_CLASS,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_STRONG_CLASS,
} from '../../../shared/ui/neutralTones';

type ChatHistoryViewModalProps = {
  sessionId: number | null;
  session: AiChatSessionAdminDetail | null;
  isLoading: boolean;
  error: string | null;
  onRetry?: () => void;
  isRetrying?: boolean;
  onClose: () => void;
};

const roleStyles: Record<string, string> = {
  user: 'bg-indigo-50 border-indigo-100 text-indigo-900',
  assistant: cn('bg-slate-50', BORDER_DEFAULT_CLASS, TEXT_STRONG_CLASS),
  system: 'bg-amber-50 border-amber-100 text-amber-900',
};

const ROLE_LABEL_KEYS: Record<string, string> = {
  user: 'chatHistory.view.role.user',
  assistant: 'chatHistory.view.role.assistant',
  system: 'chatHistory.view.role.system',
  tool: 'chatHistory.view.role.tool',
};

const MESSAGE_ESTIMATE_PX = 96;

type VirtualizedMessageListProps = {
  messages: AiChatSessionAdminDetail['messages'];
};

const VirtualizedMessageList: React.FC<VirtualizedMessageListProps> = ({ messages }) => {
  const t = useOptionalCultureT();
  const locale = useOptionalCulture()?.locale;
  const scrollRef = useRef<HTMLDivElement>(null);
  const galleryImages = useMemo(() => collectChatImageGallery(messages), [messages]);
  const rowVirtualizer = useVirtualizer({
    count: messages.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => MESSAGE_ESTIMATE_PX,
    overscan: 8,
  });

  const virtualRows = rowVirtualizer.getVirtualItems();
  const paddingTop = virtualRows.length > 0 ? virtualRows[0].start : 0;
  const paddingBottom = virtualRows.length > 0
    ? rowVirtualizer.getTotalSize() - virtualRows[virtualRows.length - 1].end
    : 0;

  return (
    <div ref={scrollRef} className={cn('min-h-0 flex-1 overflow-y-auto rounded-lg border bg-slate-50/40 p-3', BORDER_DEFAULT_CLASS)}>
      <div style={{ paddingTop, paddingBottom }}>
        {virtualRows.map((virtualRow) => {
          const message = messages[virtualRow.index];
          return (
            <div
              key={`${message.role}-${virtualRow.index}`}
              ref={rowVirtualizer.measureElement}
              data-index={virtualRow.index}
              className={cn(
                'mb-3 rounded-lg border px-3 py-2 text-sm whitespace-pre-wrap break-words',
                roleStyles[message.role] ?? roleStyles.assistant,
              )}
            >
              <div className="mb-1 flex items-center justify-between gap-2 text-xs font-semibold opacity-70">
                <span>{ROLE_LABEL_KEYS[message.role] ? t(ROLE_LABEL_KEYS[message.role]) : message.role}</span>
                {message.role === 'assistant' && message.tokenUsage ? (
                  <span className="font-normal tabular-nums">
                    {interpolateOperationsTemplate(t('chatHistory.view.tokens'), {
                      input: message.tokenUsage.inputTokens.toLocaleString(locale),
                      output: message.tokenUsage.outputTokens.toLocaleString(locale),
                    })}
                  </span>
                ) : null}
              </div>
              {message.attachments && message.attachments.length > 0 ? (
                <ChatMessageAttachments
                  attachments={message.attachments}
                  variant={message.role === 'user' ? 'user' : 'assistant'}
                  galleryImages={galleryImages}
                />
              ) : null}
              {message.content || message.attachments?.length ? (
                <ChatMessageContent
                  content={message.content}
                  attachments={message.attachments}
                  tone={message.role === 'user' ? 'user' : 'assistant'}
                  galleryImages={galleryImages}
                />
              ) : !message.attachments?.length ? (
                <span className={TEXT_MUTED_CLASS}>{t('chatHistory.view.emptyMessage')}</span>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
};

const MetaItem: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex items-baseline gap-1.5">
    <dt className={TEXT_MUTED_CLASS}>{label}</dt>
    <dd className={cn('font-semibold', TEXT_DEFAULT_CLASS)}><bdi>{children}</bdi></dd>
  </div>
);

export const ChatHistoryViewModal: React.FC<ChatHistoryViewModalProps> = ({
  sessionId,
  session,
  isLoading,
  error,
  onRetry,
  isRetrying = false,
  onClose,
}) => {
  const t = useOptionalCultureT();
  const locale = useOptionalCulture()?.locale;
  if (sessionId === null) return null;

  const title = session?.title
    ?? interpolateOperationsTemplate(t('chatHistory.view.fallbackTitle'), { id: String(sessionId) });

  return (
    <CreateEditModalShell
      size="maximized"
      shellClassName={CREATE_EDIT_MODAL_CONTENT_HEIGHT_CLASS}
      bodyOuterClassName="flex min-h-0 flex-1 flex-col"
      bodyClassName="flex min-h-0 flex-1 flex-col overflow-hidden !p-3"
      ariaLabel={title}
      title={(
        <span className="flex min-w-0 items-center gap-2">
          <MessageSquare className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true" />
          <bdi className="truncate" title={title}>{title}</bdi>
        </span>
      )}
      onClose={onClose}
      footer={(
        <AppButton intent="cancel" size="sm" onClick={onClose}>
          <X className="h-3.5 w-3.5" />
          {t('actions.close')}
        </AppButton>
      )}
    >
      {isLoading ? (
        <div className={cn('flex items-center gap-2 text-sm', TEXT_MUTED_CLASS)} role="status">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          {t('chatHistory.view.loading')}
        </div>
      ) : error ? (
        <QueryErrorPanel message={error} onRetry={onRetry} isRetrying={isRetrying} />
      ) : session ? (
        <div className="flex min-h-0 flex-1 flex-col gap-4">
          <dl className="flex shrink-0 flex-wrap gap-x-5 gap-y-1 text-xs">
            <MetaItem label={t('columns.common.user')}>{session.username}</MetaItem>
            <MetaItem label={t('columns.common.model')}>{session.modelId ?? '-'}</MetaItem>
            <MetaItem label={t('columns.common.messages')}>{session.messageCount.toLocaleString(locale)}</MetaItem>
            <MetaItem label={t('columns.common.tokenUsage')}>
              {interpolateOperationsTemplate(t('chatHistory.view.tokens'), {
                input: session.totalInputTokens.toLocaleString(locale),
                output: session.totalOutputTokens.toLocaleString(locale),
              })}
            </MetaItem>
            <MetaItem label={t('columns.common.created')}><DisplayDate value={session.createdAt} /></MetaItem>
            <MetaItem label={t('columns.common.updated')}><DisplayDate value={session.updatedAt} /></MetaItem>
            {session.userDeleted ? (
              <div className="font-semibold text-amber-700">{t('columns.common.userDeleted')}</div>
            ) : null}
          </dl>

          {session.messages.length === 0 ? (
            <div className={cn('text-sm', TEXT_MUTED_CLASS)}>{t('chatHistory.view.noMessages')}</div>
          ) : (
            <VirtualizedMessageList messages={session.messages} />
          )}
        </div>
      ) : null}
    </CreateEditModalShell>
  );
};
