import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Loader2, Send, X, XCircle } from 'lucide-react';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import { cn } from '../../lib/utils';
import type { MessagingChannelKey, MessagingChannelOption, MessagingChannelSendResult } from '../api/contracts/messaging/types';
import { formatDeleteErrorMessage } from '../api/mutationErrorMessage';
import { operatorDirectMessageApi } from '../api/operatorDirectMessageApi';
import { useMessagingChannelOptionsQuery } from '../api/queries/messagingSettings';
import {
  AppButton,
  CreateEditModalShell,
  FormField,
  QueryErrorPanel,
  UiInput,
  UiTextarea,
} from '../ui';
import { MessagingChannelTreePicker } from './MessagingChannelTreePicker';
import { OPERATOR_DIRECT_MESSAGE_BODY_MAX, OPERATOR_DIRECT_MESSAGE_TITLE_MAX } from './operatorDirectMessage';

export type SendMessageRecipient = { id: number; username: string };

type SendMessageDialogProps = {
  /** The person the message goes to; the dialog is closed while this is null. */
  recipient: SendMessageRecipient | null;
  onClose: () => void;
};

/** Every channel is known by the name the admin gave it; a deleted one shows its dispatch key. */
const channelLabel = (option: { channel: MessagingChannelKey; name: string }): string => (
  option.name || option.channel
);

/**
 * Admin "Send message" to one person on several channels at once (#51, #83): the channel instances
 * set up in Settings → Messaging channels, by name, in a tree grouped by kind. Channels that cannot
 * reach this person are shown disabled with the reason. After sending, each channel's result stays on screen.
 */
export const SendMessageDialog: React.FC<SendMessageDialogProps> = ({ recipient, onClose }) => {
  const t = useOptionalCultureT();
  const open = recipient !== null;
  const optionsQuery = useMessagingChannelOptionsQuery(recipient?.id ?? null, open);
  const options: MessagingChannelOption[] = optionsQuery.data?.channels ?? [];
  const contact = optionsQuery.data?.recipient ?? null;

  /** null until the operator changes the pick; then in-app is picked by default. */
  const [picked, setPicked] = useState<MessagingChannelKey[] | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [href, setHref] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<MessagingChannelSendResult[] | null>(null);

  useEffect(() => {
    setPicked(null);
    setTitle('');
    setBody('');
    setHref('');
    setError(null);
    setResults(null);
  }, [recipient?.id]);

  const selected: MessagingChannelKey[] = picked
    ?? options.filter((option) => option.kind === 'IN_APP' && option.available).map((option) => option.channel);


  const handleSend = useCallback(async () => {
    if (!recipient) return;
    if (!title.trim() || !body.trim()) {
      setError(t('shell.sendMessage.fieldsRequired'));
      return;
    }
    if (selected.length === 0) {
      setError(t('shell.sendMessage.channelsRequired'));
      return;
    }
    setBusy(true);
    setError(null);
    setResults(null);
    try {
      setResults(await operatorDirectMessageApi.send({
        userId: recipient.id,
        title: title.trim(),
        body: body.trim(),
        href: href.trim() || null,
        channels: selected,
      }));
    } catch (err) {
      setError(formatDeleteErrorMessage(err, t, 'shell.sendMessage.sendFailed'));
    } finally {
      setBusy(false);
    }
  }, [body, href, recipient, selected, t, title]);

  if (!recipient) {
    return null;
  }

  const canSend = !busy && title.trim().length > 0 && body.trim().length > 0 && selected.length > 0;

  return (
    <CreateEditModalShell
      size="lg"
      shellClassName="flex min-h-0 flex-col overflow-hidden"
      title={t('shell.sendMessage.title').replaceAll('{name}', recipient.username)}
      icon={<Send />}
      onClose={onClose}
      onBackdropClick={onClose}
      closeDisabled={busy}
      footer={(
        <>
          <AppButton intent="cancel" onClick={onClose} disabled={busy}>
            <X className="h-3.5 w-3.5" />
            {t('shell.sendMessage.close')}
          </AppButton>
          <AppButton intent="primary" onClick={() => void handleSend()} disabled={!canSend}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Send className="h-3.5 w-3.5" aria-hidden />}
            {busy ? t('shell.sendMessage.sending') : t('shell.sendMessage.send')}
          </AppButton>
        </>
      )}
    >
      <div className="flex flex-col gap-4">
        <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-xs text-slate-600">
          <bdi className="font-semibold text-slate-800">{recipient.username}</bdi>
          {contact ? (
            <>
              <bdi>{contact.mobile || t('shell.sendMessage.noMobile')}</bdi>
              <bdi className="min-w-0 break-all">{contact.email || t('shell.sendMessage.noEmail')}</bdi>
            </>
          ) : null}
        </p>
        <FormField label={t('shell.sendMessage.channels')}>
          {optionsQuery.isLoading ? (
            <p className="text-xs text-slate-500">{t('shell.sendMessage.loadingChannels')}</p>
          ) : optionsQuery.isError ? (
            <QueryErrorPanel
              className="h-auto py-3"
              message={t('shell.sendMessage.channelsLoadFailed')}
              onRetry={() => { void optionsQuery.refetch(); }}
              isRetrying={optionsQuery.isFetching}
            />
          ) : options.length === 0 ? (
            <p className="text-xs text-slate-500">{t('shell.sendMessage.noChannels')}</p>
          ) : (
            <MessagingChannelTreePicker
              idPrefix="send-message-channel"
              items={options.map((option) => ({
                channel: option.channel,
                kind: option.kind,
                name: option.name,
                disabledReason: !option.available && option.reason ? t(`shell.sendMessage.reason.${option.reason}`) : null,
              }))}
              value={selected}
              onChange={setPicked}
              kindLabel={(kind) => t(`shell.sendMessage.kind.${kind}`)}
              disabled={busy}
            />
          )}
        </FormField>
        <FormField label={t('shell.sendMessage.messageTitle')}>
          <UiInput
            value={title}
            maxLength={OPERATOR_DIRECT_MESSAGE_TITLE_MAX}
            onChange={(event) => setTitle(event.target.value)}
            disabled={busy}
            aria-label={t('shell.sendMessage.messageTitle')}
          />
        </FormField>
        <FormField label={t('shell.sendMessage.body')}>
          <UiTextarea
            value={body}
            maxLength={OPERATOR_DIRECT_MESSAGE_BODY_MAX}
            onChange={(event) => setBody(event.target.value)}
            rows={5}
            disabled={busy}
            aria-label={t('shell.sendMessage.body')}
          />
        </FormField>
        <FormField label={t('shell.sendMessage.link')}>
          <UiInput
            value={href}
            maxLength={500}
            dir="ltr"
            placeholder={t('shell.sendMessage.linkPlaceholder')}
            onChange={(event) => setHref(event.target.value)}
            disabled={busy}
            aria-label={t('shell.sendMessage.link')}
          />
        </FormField>
        {error ? <p role="alert" className="text-xs font-semibold text-rose-600"><bdi>{error}</bdi></p> : null}
        {results ? (
          <ul className="flex flex-col gap-1.5" aria-live="polite">
            {results.map((result) => (
              <li key={result.channel} className="flex items-start gap-2 text-xs">
                {result.ok
                  ? <CheckCircle2 className="mt-px h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
                  : <XCircle className="mt-px h-4 w-4 shrink-0 text-rose-600" aria-hidden />}
                <div className="min-w-0">
                  <bdi className="font-semibold text-slate-800">{channelLabel(result)}</bdi>
                  <span className={cn('ms-1.5', result.ok ? 'text-emerald-700' : 'text-rose-700')}>
                    {result.ok ? t('shell.sendMessage.sent') : t('shell.sendMessage.failed')}
                  </span>
                  {!result.ok && result.safeMessage ? <p className="text-slate-600"><bdi>{result.safeMessage}</bdi></p> : null}
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </CreateEditModalShell>
  );
};
