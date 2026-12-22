import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, MessageSquare, Paperclip, Send, X } from 'lucide-react';
import {
  AppButton,
  CreateEditModalShell,
  FormField,
  NativeButton,
  UiInput,
  UiTextarea,
} from '../../../shared/ui';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { resolveCultureLabel } from '../../../core/culture/cultureShellKeys';
import {
  directMessagesApi,
  type DirectMessageRecipient,
} from '../../../shared/api/directMessagesApi';
import {
  notifyPersonalInboxChangedWithFallback,
  personalInboxApi,
} from '../../../shared/api/personalInboxApi';
import { useAppBootQuery } from '../../../shared/api/queries/boot';
import { uploadDirectMessageAttachments } from '../../../shared/lib/directMessageAttachmentUpload';
import { getDirectMessageSessionKey } from '../../../shared/lib/directMessageSessionKey';
import { formatDeleteErrorMessage } from '../../../shared/api/mutationErrorMessage';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import { cn } from '../../../lib/utils';
import {
  BORDER_DEFAULT_CLASS,
  TEXT_DEFAULT_CLASS,
  TEXT_MUTED_CLASS,
  TEXT_SECONDARY_CLASS,
  TEXT_STRONG_CLASS,
  TEXT_SUBTLE_CLASS,
} from '../../../shared/ui/neutralTones';

type DirectMessageComposeDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSent?: (threadId: number) => void;
  /** Recipient fixed by the caller (for example from a user profile); the picker is locked. */
  fixedRecipient?: DirectMessageRecipient | null;
};

type StagedAttachment = {
  id: string;
  fileName: string;
};

export const DirectMessageComposeDialog: React.FC<DirectMessageComposeDialogProps> = ({
  open,
  onOpenChange,
  onSent,
  fixedRecipient = null,
}) => {
  const t = useOptionalCultureT();
  const title = resolveCultureLabel(t, 'shell.inbox.directMessage.composeTitle', 'Send a direct message');
  const recipientLabel = resolveCultureLabel(t, 'shell.inbox.directMessage.recipient', 'Recipient');
  const recipientPlaceholder = resolveCultureLabel(
    t,
    'shell.inbox.directMessage.recipientPlaceholder',
    'Search by username…',
  );
  const bodyLabel = resolveCultureLabel(t, 'shell.inbox.directMessage.body', 'Message');
  const sendLabel = resolveCultureLabel(t, 'shell.inbox.directMessage.send', 'Send');
  const attachLabel = resolveCultureLabel(t, 'shell.inbox.correspondence.attachFiles', 'Attach files');
  const messageOrAttachmentLabel = resolveCultureLabel(
    t,
    'shell.inbox.correspondence.messageOrAttachmentRequired',
    'Enter a message or attach at least one file.',
  );
  const removeAttachmentLabel = resolveCultureLabel(t, 'feedback.submit.removeAttachment', 'Remove attachment');

  const bootQuery = useAppBootQuery();
  const allowAttachments = bootQuery.data?.feedbackPolicy?.allowAttachments ?? false;

  const [search, setSearch] = useState('');
  const [recipients, setRecipients] = useState<DirectMessageRecipient[]>([]);
  const [searchState, setSearchState] = useState<'idle' | 'empty' | 'failed'>('idle');
  const [selected, setSelected] = useState<DirectMessageRecipient | null>(null);
  const [body, setBody] = useState('');
  const [attachments, setAttachments] = useState<StagedAttachment[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const fixedRecipientId = fixedRecipient?.id ?? null;
  const fixedRecipientName = fixedRecipient?.username ?? '';

  useEffect(() => {
    if (!open) {
      setSearch('');
      setRecipients([]);
      setSelected(null);
      setBody('');
      setAttachments([]);
      setError(null);
      return;
    }
    if (fixedRecipientId !== null) {
      setSelected({ id: fixedRecipientId, username: fixedRecipientName });
      setSearch(fixedRecipientName);
    }
  }, [open, fixedRecipientId, fixedRecipientName]);

  useEffect(() => {
    if (!open || fixedRecipientId !== null) {
      return;
    }
    const term = search.trim();
    setSearchState('idle');
    if (term.length < 1 || selected) {
      setRecipients([]);
      return;
    }
    let cancelled = false;
    const handle = window.setTimeout(() => {
      void directMessagesApi.searchRecipients(term)
        .then((rows) => {
          if (cancelled) return;
          setRecipients(rows);
          setSearchState(rows.length === 0 ? 'empty' : 'idle');
        })
        .catch(() => {
          if (cancelled) return;
          setRecipients([]);
          setSearchState('failed');
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [open, search, selected, fixedRecipientId]);

  const handlePickFiles = useCallback(async (files: FileList | null) => {
    if (!files?.length || !allowAttachments) {
      return;
    }
    setIsUploading(true);
    setError(null);
    try {
      const uploaded = await uploadDirectMessageAttachments([...files]);
      setAttachments((current) => [
        ...current,
        ...uploaded.map((file) => ({ id: file.id, fileName: file.fileName })),
      ]);
    } catch (err) {
      setError(formatDeleteErrorMessage(err, t, 'feedback.submit.uploadError'));
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  }, [allowAttachments, t]);

  const handleSend = useCallback(async () => {
    if (!selected) {
      setError(t('directMessages.compose.recipientRequired'));
      return;
    }
    const trimmed = body.trim();
    const attachmentIds = attachments.map((row) => row.id);
    if (!trimmed && attachmentIds.length === 0) {
      setError(messageOrAttachmentLabel);
      return;
    }
    if (busy) return;
    setBusy(true);
    setError(null);
    const stagedSessionKey = getDirectMessageSessionKey();
    try {
      const { thread } = await directMessagesApi.createThread({
        recipientUserId: selected.id,
        body: trimmed || undefined,
        attachmentIds: attachmentIds.length ? attachmentIds : undefined,
        stagedSessionKey: attachmentIds.length ? stagedSessionKey : undefined,
      });
      const summary = await personalInboxApi.summary();
      await notifyPersonalInboxChangedWithFallback(summary);
      onOpenChange(false);
      onSent?.(thread.id);
    } catch (err) {
      setError(formatDeleteErrorMessage(err, t, 'shell.inbox.directMessage.sendFailed'));
    } finally {
      setBusy(false);
    }
  }, [
    attachments,
    body,
    busy,
    messageOrAttachmentLabel,
    onOpenChange,
    onSent,
    selected,
    t,
  ]);

  const canSend = Boolean(selected) && (body.trim().length > 0 || attachments.length > 0);

  if (!open) {
    return null;
  }

  return (
    <CreateEditModalShell
      onClose={busy ? () => undefined : () => onOpenChange(false)}
      ariaLabel={title}
      title={(
        <span className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 shrink-0 text-sky-600" aria-hidden />
          {title}
        </span>
      )}
      size="md"
      footer={(
        <>
          <AppButton intent="cancel" size="sm" onClick={() => onOpenChange(false)} disabled={busy}>
            <X className="h-3.5 w-3.5" aria-hidden />
            {t('actions.cancel')}
          </AppButton>
          <AppButton
            intent="primary"
            size="sm"
            onClick={() => void handleSend()}
            disabled={busy || isUploading || !canSend}
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Send className="h-3.5 w-3.5" aria-hidden />}
            {busy ? t('directMessages.compose.sending') : sendLabel}
          </AppButton>
        </>
      )}
    >
      <div className="flex flex-col gap-4">
        {error ? <p role="alert" className="text-xs font-semibold text-rose-600"><bdi>{error}</bdi></p> : null}
        <FormField label={recipientLabel}>
          <UiInput
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setSelected(null);
            }}
            placeholder={recipientPlaceholder}
            disabled={busy || fixedRecipientId !== null}
            aria-label={recipientLabel}
          />
          {selected && fixedRecipientId === null ? (
            <p className={cn('mt-1 text-xs', TEXT_SECONDARY_CLASS)}>
              {interpolateOperationsTemplate(t('directMessages.compose.to'), { name: selected.username })}
            </p>
          ) : null}
          {!selected && recipients.length > 0 ? (
            <ul className={cn('mt-2 max-h-36 overflow-y-auto rounded-md border p-1', BORDER_DEFAULT_CLASS)}>
              {recipients.map((row) => (
                <li key={row.id}>
                  <NativeButton
                    className={cn('w-full rounded-md px-2 py-1.5 text-start text-sm hover:bg-slate-50', TEXT_STRONG_CLASS)}
                    onClick={() => {
                      setSelected(row);
                      setSearch(row.username);
                      setRecipients([]);
                    }}
                  >
                    <bdi>{row.username}</bdi>
                  </NativeButton>
                </li>
              ))}
            </ul>
          ) : null}
          {searchState === 'empty' ? (
            <p className={cn('mt-1 text-xs', TEXT_MUTED_CLASS)}>{t('directMessages.compose.noRecipients')}</p>
          ) : null}
          {searchState === 'failed' ? (
            <p role="alert" className="mt-1 text-xs text-rose-600">{t('directMessages.compose.recipientSearchFailed')}</p>
          ) : null}
        </FormField>
        <FormField label={bodyLabel}>
          <UiTextarea
            value={body}
            onChange={(event) => setBody(event.target.value)}
            rows={5}
            disabled={busy}
            aria-label={bodyLabel}
          />
          {allowAttachments ? (
            <div className="mt-2">
              <input
                ref={fileInputRef}
                type="file"
                multiple
                className="sr-only"
                onChange={(event) => void handlePickFiles(event.target.files)}
              />
              <div className="flex flex-col gap-2">
                <div className="flex justify-end">
                  <AppButton
                    type="button"
                    size="sm"
                    intent="utility"
                    disabled={busy || isUploading}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    {isUploading
                      ? <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden />
                      : <Paperclip className="h-3.5 w-3.5 shrink-0" aria-hidden />}
                    {isUploading ? t('directMessages.compose.uploading') : attachLabel}
                  </AppButton>
                </div>
                {attachments.length > 0 ? (
                  <ul className="flex flex-col gap-1">
                    {attachments.map((file) => (
                      <li
                        key={file.id}
                        className={cn('flex items-center justify-between gap-2 text-xs', TEXT_DEFAULT_CLASS)}
                      >
                        <span className="inline-flex min-w-0 items-center gap-1.5">
                          <Paperclip className={cn('h-3 w-3 shrink-0', TEXT_SUBTLE_CLASS)} aria-hidden />
                          <bdi className="truncate">{file.fileName}</bdi>
                        </span>
                        <AppButton
                          intent="utility"
                          size="icon-sm"
                          disabled={busy}
                          aria-label={removeAttachmentLabel}
                          title={removeAttachmentLabel}
                          onClick={() => setAttachments((current) => current.filter((row) => row.id !== file.id))}
                        >
                          <X className="h-3.5 w-3.5" aria-hidden />
                        </AppButton>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </div>
          ) : null}
        </FormField>
      </div>
    </CreateEditModalShell>
  );
};
