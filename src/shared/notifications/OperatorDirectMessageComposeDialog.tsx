import React, { useCallback, useEffect, useState } from 'react';
import {
  AppButton,
  CreateEditModalShell,
  FormField,
  UiCheckboxChoice,
  UiInput,
  UiTextarea,
} from '../ui';
import type { OperatorDirectMessageChannel } from './operatorDirectMessage';
import { useCultureT } from '../../core/culture/CultureContext';
import { resolveCultureLabel } from '../../core/culture/cultureShellKeys';
import { directMessagesApi, type DirectMessageRecipient } from '../api/directMessagesApi';
import { operatorDirectMessageApi } from '../api/operatorDirectMessageApi';
import { cn } from '../../lib/utils';

type OperatorDirectMessageComposeDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSent?: () => void;
  initialRecipientUserId?: number | null;
  initialRecipientUsername?: string | null;
};

export const OperatorDirectMessageComposeDialog: React.FC<OperatorDirectMessageComposeDialogProps> = ({
  open,
  onOpenChange,
  onSent,
  initialRecipientUserId = null,
  initialRecipientUsername = null,
}) => {
  const t = useCultureT();
  const titleLabel = resolveCultureLabel(t, 'shell.inbox.operatorNotify.composeTitle', 'Send notification to user');
  const notifyTitleLabel = resolveCultureLabel(t, 'shell.inbox.operatorNotify.title', 'Title');
  const titlePlaceholder = resolveCultureLabel(t, 'shell.inbox.operatorNotify.titlePlaceholder', 'Short subject line');
  const recipientLabel = resolveCultureLabel(t, 'shell.inbox.directMessage.recipient', 'Recipient');
  const recipientPlaceholder = resolveCultureLabel(
    t,
    'shell.inbox.directMessage.recipientPlaceholder',
    'Search by username…',
  );
  const bodyLabel = resolveCultureLabel(t, 'shell.inbox.directMessage.body', 'Message');
  const sendLabel = resolveCultureLabel(t, 'shell.inbox.operatorNotify.send', 'Send notification');
  const sendFailedLabel = resolveCultureLabel(t, 'shell.inbox.operatorNotify.sendFailed', 'Could not send the notification.');
  const channelsLabel = resolveCultureLabel(t, 'shell.inbox.operatorNotify.channels', 'Delivery');
  const channelInAppLabel = resolveCultureLabel(t, 'shell.inbox.operatorNotify.channelInApp', 'In-app notification');
  const channelEmailLabel = resolveCultureLabel(t, 'shell.inbox.operatorNotify.channelEmail', 'Email');
  const channelsRequiredLabel = resolveCultureLabel(
    t,
    'shell.inbox.operatorNotify.channelsRequired',
    'Select at least one delivery channel.',
  );

  const [search, setSearch] = useState('');
  const [recipients, setRecipients] = useState<DirectMessageRecipient[]>([]);
  const [selected, setSelected] = useState<DirectMessageRecipient | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [channelInApp, setChannelInApp] = useState(true);
  const [channelEmail, setChannelEmail] = useState(false);

  useEffect(() => {
    if (!open) {
      setSearch('');
      setRecipients([]);
      setSelected(null);
      setTitle('');
      setBody('');
      setChannelInApp(true);
      setChannelEmail(false);
      setError(null);
      return;
    }
    if (initialRecipientUserId != null && initialRecipientUsername?.trim()) {
      setSelected({ id: initialRecipientUserId, username: initialRecipientUsername.trim() });
      setSearch(initialRecipientUsername.trim());
    }
  }, [open, initialRecipientUserId, initialRecipientUsername]);

  useEffect(() => {
    if (!open || selected) {
      return;
    }
    const term = search.trim();
    if (term.length < 1) {
      setRecipients([]);
      return;
    }
    const handle = window.setTimeout(() => {
      void directMessagesApi.searchRecipients(term).then(setRecipients).catch(() => setRecipients([]));
    }, 250);
    return () => window.clearTimeout(handle);
  }, [open, search, selected]);

  const handleSend = useCallback(async () => {
    if (!selected) {
      setError(recipientLabel);
      return;
    }
    const trimmedTitle = title.trim();
    const trimmedBody = body.trim();
    if (!trimmedTitle || !trimmedBody) {
      setError(resolveCultureLabel(t, 'shell.inbox.operatorNotify.fieldsRequired', 'Title and message are required.'));
      return;
    }
    const channels: OperatorDirectMessageChannel[] = [];
    if (channelInApp) channels.push('IN_APP');
    if (channelEmail) channels.push('EMAIL');
    if (channels.length === 0) {
      setError(channelsRequiredLabel);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await operatorDirectMessageApi.send({
        userId: selected.id,
        title: trimmedTitle,
        body: trimmedBody,
        channels,
      });
      onOpenChange(false);
      onSent?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : sendFailedLabel);
    } finally {
      setBusy(false);
    }
  }, [
    body,
    channelEmail,
    channelInApp,
    channelsRequiredLabel,
    onOpenChange,
    onSent,
    recipientLabel,
    selected,
    sendFailedLabel,
    t,
    title,
  ]);

  const canSend = Boolean(selected)
    && title.trim().length > 0
    && body.trim().length > 0
    && (channelInApp || channelEmail);

  if (!open) {
    return null;
  }

  return (
    <CreateEditModalShell
      onClose={() => onOpenChange(false)}
      title={titleLabel}
      size="md"
      footer={(
        <>
          <AppButton intent="cancel" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </AppButton>
          <AppButton intent="primary" onClick={() => void handleSend()} disabled={busy || !canSend}>
            {sendLabel}
          </AppButton>
        </>
      )}
    >
      <div className="flex flex-col gap-4">
        <FormField label={recipientLabel}>
          <UiInput
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setSelected(null);
            }}
            placeholder={recipientPlaceholder}
            disabled={busy || initialRecipientUserId != null}
            aria-label={recipientLabel}
          />
          {selected ? (
            <p className="mt-1 text-xs text-slate-600">
              To:
              {' '}
              <span className="font-medium text-slate-800">{selected.username}</span>
            </p>
          ) : null}
          {!selected && recipients.length > 0 ? (
            <ul className="mt-2 max-h-36 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50/80 p-1">
              {recipients.map((row) => (
                <li key={row.id}>
                  <button
                    type="button"
                    className={cn(
                      'w-full rounded-md px-2 py-1.5 text-start text-sm text-slate-800 hover:bg-white',
                    )}
                    onClick={() => {
                      setSelected(row);
                      setSearch(row.username);
                      setRecipients([]);
                    }}
                  >
                    {row.username}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </FormField>
        <FormField label={notifyTitleLabel}>
          <UiInput
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder={titlePlaceholder}
            disabled={busy}
            aria-label={notifyTitleLabel}
          />
        </FormField>
        <FormField label={bodyLabel}>
          <UiTextarea
            value={body}
            onChange={(event) => setBody(event.target.value)}
            rows={5}
            disabled={busy}
            aria-label={bodyLabel}
          />
        </FormField>
        <FormField label={channelsLabel}>
          <div className="flex flex-col gap-2">
            <UiCheckboxChoice
              checked={channelInApp}
              onChange={setChannelInApp}
              disabled={busy}
            >
              {channelInAppLabel}
            </UiCheckboxChoice>
            <UiCheckboxChoice
              checked={channelEmail}
              onChange={setChannelEmail}
              disabled={busy}
            >
              {channelEmailLabel}
            </UiCheckboxChoice>
          </div>
        </FormField>
        {error ? <p className="text-xs text-rose-600">{error}</p> : null}
      </div>
    </CreateEditModalShell>
  );
};