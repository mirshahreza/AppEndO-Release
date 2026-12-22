import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Forward, Loader2, Paperclip, Reply, Send, X } from 'lucide-react';
import type {
  PersonalInboxItem,
  PersonalInboxPresetTitleOption,
  PersonalInboxTagOption,
} from '../api/contracts/personal-inbox/types';
import {
  AppButton,
  CreateEditModalShell,
  FormField,
  UiInput,
  UiTextarea,
} from '../ui';
import { useOptionalCultureT } from '../../core/culture/CultureContext';
import { resolveCultureLabel } from '../../core/culture/cultureShellKeys';
import { formatDeleteErrorMessage } from '../api/mutationErrorMessage';
import { directMessagesApi, type DirectMessageRecipient } from '../api/directMessagesApi';
import {
  notifyPersonalInboxChangedWithFallback,
  personalInboxApi,
} from '../api/personalInboxApi';
import { useAppBootQuery } from '../api/queries/boot';
import { uploadDirectMessageAttachments } from '../lib/directMessageAttachmentUpload';
import { uploadFeedbackAttachments } from '../lib/feedbackAttachmentUpload';
import { getDirectMessageSessionKey } from '../lib/directMessageSessionKey';
import { getFeedbackSessionKey } from '../lib/feedbackSessionKey';
import { cn } from '../../lib/utils';

type StagedCorrespondenceAttachment = {
  id: string;
  fileName: string;
};

type PersonalInboxCorrespondenceMode = 'reply' | 'forward';

type PersonalInboxCorrespondenceDialogProps = {
  open: boolean;
  mode: PersonalInboxCorrespondenceMode;
  item: PersonalInboxItem | null;
  onOpenChange: (open: boolean) => void;
  onCompleted?: () => void;
};

export const PersonalInboxCorrespondenceDialog: React.FC<PersonalInboxCorrespondenceDialogProps> = ({
  open,
  mode,
  item,
  onOpenChange,
  onCompleted,
}) => {
  const t = useOptionalCultureT();
  const title = mode === 'reply'
    ? resolveCultureLabel(t, 'shell.inbox.correspondence.replyTitle', 'Reply')
    : resolveCultureLabel(t, 'shell.inbox.correspondence.forwardTitle', 'Forward');
  const bodyLabel = resolveCultureLabel(t, 'shell.inbox.correspondence.body', 'Message');
  const noteLabel = resolveCultureLabel(t, 'shell.inbox.correspondence.forwardNote', 'Optional note');
  const recipientLabel = resolveCultureLabel(t, 'shell.inbox.correspondence.recipient', 'Recipient');
  const recipientPlaceholder = resolveCultureLabel(
    t,
    'shell.inbox.directMessage.recipientPlaceholder',
    'Search by username…',
  );
  const sendLabel = mode === 'reply'
    ? resolveCultureLabel(t, 'shell.inbox.correspondence.sendReply', 'Send reply')
    : resolveCultureLabel(t, 'shell.inbox.correspondence.sendForward', 'Forward copy');
  const keepCopyHint = resolveCultureLabel(
    t,
    'shell.inbox.correspondence.forwardKeepCopyHint',
    'A copy stays in your inbox. The recipient gets a new notification or message.',
  );
  const attachLabel = resolveCultureLabel(t, 'shell.inbox.correspondence.attachFiles', 'Attach files');
  const removeAttachmentLabel = resolveCultureLabel(t, 'feedback.submit.removeAttachment', 'Remove attachment');
  const messageOrAttachmentLabel = resolveCultureLabel(
    t,
    'shell.inbox.correspondence.messageOrAttachmentRequired',
    'Enter a message or attach at least one file.',
  );
  const messageBundleLabel = resolveCultureLabel(
    t,
    'shell.inbox.correspondence.messageBundle',
    'Message and attachments',
  );
  const presetSectionLabel = resolveCultureLabel(
    t,
    'shell.inbox.correspondence.presetTitles',
    'Preset titles',
  );
  const presetTagFilterAllLabel = resolveCultureLabel(
    t,
    'shell.inbox.correspondence.presetTagFilterAll',
    'All tags',
  );

  const bootQuery = useAppBootQuery();
  const allowAttachments = bootQuery.data?.feedbackPolicy?.allowAttachments ?? false;

  const [body, setBody] = useState('');
  const [note, setNote] = useState('');
  const [search, setSearch] = useState('');
  const [recipients, setRecipients] = useState<DirectMessageRecipient[]>([]);
  const [selected, setSelected] = useState<DirectMessageRecipient | null>(null);
  /** Outcome of the last recipient search, so an empty list says why it is empty. */
  const [recipientSearch, setRecipientSearch] = useState<'idle' | 'done' | 'failed'>('idle');
  const [attachments, setAttachments] = useState<StagedCorrespondenceAttachment[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [presetTitles, setPresetTitles] = useState<PersonalInboxPresetTitleOption[]>([]);
  const [inboxTags, setInboxTags] = useState<PersonalInboxTagOption[]>([]);
  const [tagFilterId, setTagFilterId] = useState('');
  const [selectedPresetId, setSelectedPresetId] = useState('');

  const canAttachFiles = allowAttachments && item != null && (
    mode === 'forward'
    || item.kind === 'feedback'
    || (mode === 'reply' && item.kind === 'direct_message')
  );

  const tagById = useMemo(
    () => new Map(inboxTags.map((tag) => [tag.id, tag])),
    [inboxTags],
  );

  const visiblePresets = useMemo(() => {
    if (!tagFilterId) {
      return presetTitles;
    }
    return presetTitles.filter((preset) => preset.tagIds.includes(tagFilterId));
  }, [presetTitles, tagFilterId]);

  const selectedPreset = useMemo(
    () => presetTitles.find((preset) => preset.id === selectedPresetId) ?? null,
    [presetTitles, selectedPresetId],
  );

  const applyPreset = useCallback((preset: PersonalInboxPresetTitleOption) => {
    setSelectedPresetId(preset.id);
    const text = preset.defaultBody ?? '';
    if (mode === 'reply') {
      setBody(text);
    } else {
      setNote(text);
    }
  }, [mode]);

  useEffect(() => {
    if (!open) {
      setBody('');
      setNote('');
      setSearch('');
      setRecipients([]);
      setRecipientSearch('idle');
      setSelected(null);
      setAttachments([]);
      setPresetTitles([]);
      setInboxTags([]);
      setTagFilterId('');
      setSelectedPresetId('');
      setError(null);
      return;
    }
    void personalInboxApi.correspondenceVocab()
      .then(({ presetTitles: presets, tags }) => {
        setPresetTitles(presets);
        setInboxTags(tags);
      })
      .catch(() => {
        setPresetTitles([]);
        setInboxTags([]);
      });
  }, [open]);

  useEffect(() => {
    if (!open || mode !== 'forward') {
      return;
    }
    const term = search.trim();
    setRecipientSearch('idle');
    if (term.length < 1) {
      setRecipients([]);
      return;
    }
    let cancelled = false;
    const handle = window.setTimeout(() => {
      void directMessagesApi.searchRecipients(term)
        .then((rows) => {
          if (cancelled) return;
          setRecipients(rows);
          setRecipientSearch('done');
        })
        .catch(() => {
          if (cancelled) return;
          setRecipients([]);
          setRecipientSearch('failed');
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [mode, open, search]);

  const handlePickFiles = useCallback(async (files: FileList | null) => {
    if (!files?.length || !canAttachFiles) {
      return;
    }
    setIsUploading(true);
    setError(null);
    try {
      const uploaded = item?.kind === 'direct_message' && mode === 'reply'
        ? await uploadDirectMessageAttachments([...files])
        : await uploadFeedbackAttachments([...files]);
      setAttachments((current) => [
        ...current,
        ...uploaded.map((row) => ({ id: row.id, fileName: row.fileName })),
      ]);
    } catch (err) {
      setError(formatDeleteErrorMessage(err, t, 'shell.inbox.correspondence.uploadFailed'));
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  }, [canAttachFiles, item?.kind, mode, t]);

  const handleSubmit = useCallback(async () => {
    if (!item) {
      return;
    }
    if (mode === 'forward' && !selected) {
      setError(t('shell.inbox.correspondence.recipientRequired'));
      return;
    }
    const message = body.trim();
    const attachmentIds = attachments.map((row) => row.id);
    if (mode === 'reply' && !message && attachmentIds.length === 0) {
      setError(messageOrAttachmentLabel);
      return;
    }
    setBusy(true);
    setError(null);
    const stagedSessionKey = mode === 'reply' && item.kind === 'direct_message'
      ? getDirectMessageSessionKey()
      : getFeedbackSessionKey();
    try {
      if (mode === 'reply') {
        const { summary } = await personalInboxApi.replyToItem(item.id, message, {
          stagedSessionKey,
          attachmentIds,
        });
        await notifyPersonalInboxChangedWithFallback(summary);
      } else {
        const { summary } = await personalInboxApi.forwardItem(
          item.id,
          selected!.id,
          note.trim() || message || undefined,
          { stagedSessionKey, attachmentIds },
        );
        await notifyPersonalInboxChangedWithFallback(summary);
      }
      onOpenChange(false);
      onCompleted?.();
    } catch (err) {
      setError(formatDeleteErrorMessage(err, t, 'shell.inbox.correspondence.sendFailed'));
    } finally {
      setBusy(false);
    }
  }, [
    attachments,
    body,
    item,
    messageOrAttachmentLabel,
    mode,
    note,
    onCompleted,
    onOpenChange,
    selected,
    t,
  ]);

  if (!open || !item) {
    return null;
  }

  return (
    <CreateEditModalShell
      onClose={() => onOpenChange(false)}
      title={title}
      icon={mode === 'reply' ? <Reply /> : <Forward />}
      subtitle={<bdi>{item.title}</bdi>}
      size="md"
      closeDisabled={busy}
      footer={(
        <>
          <AppButton type="button" intent="cancel" onClick={() => onOpenChange(false)} disabled={busy}>
            <X className="h-3.5 w-3.5" aria-hidden />
            {t('actions.cancel')}
          </AppButton>
          <AppButton
            type="button"
            intent="primary"
            disabled={busy || isUploading}
            onClick={() => void handleSubmit()}
          >
            {busy
              ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              : mode === 'reply'
                ? <Send className="h-3.5 w-3.5" aria-hidden />
                : <Forward className="h-3.5 w-3.5" aria-hidden />}
            {busy ? t('shell.sendMessage.sending') : sendLabel}
          </AppButton>
        </>
      )}
    >
      <div className="flex flex-col gap-3">
        {mode === 'forward' ? (
          <>
            <p className="m-0 text-xs text-slate-600">{keepCopyHint}</p>
            <FormField label={recipientLabel}>
              <UiInput
                size="sm"
                aiAssist={false}
                autoDir={false}
                placeholder={recipientPlaceholder}
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setSelected(null);
                }}
              />
            </FormField>
            {recipients.length > 0 && !selected ? (
              <ul className="max-h-32 overflow-y-auto rounded-md border border-slate-200 p-1">
                {recipients.map((row) => (
                  <li key={row.id}>
                    <button
                      type="button"
                      className={cn(
                        'w-full rounded px-2 py-1.5 text-start text-sm text-slate-800 hover:bg-slate-50',
                      )}
                      onClick={() => {
                        setSelected(row);
                        setSearch(row.username);
                        setRecipients([]);
                      }}
                    >
                      <bdi>{row.username}</bdi>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            {!selected && recipientSearch === 'failed' ? (
              <p role="alert" className="text-xs font-semibold text-rose-600">
                {t('shell.inbox.correspondence.recipientSearchFailed')}
              </p>
            ) : !selected && recipientSearch === 'done' && recipients.length === 0 ? (
              <p className="text-xs text-slate-500">{t('shell.inbox.correspondence.recipientNotFound')}</p>
            ) : null}
          </>
        ) : null}
        {presetTitles.length > 0 ? (
          <div className="space-y-2">
            <p className="m-0 text-xs font-semibold text-slate-700">{presetSectionLabel}</p>
            {inboxTags.length > 0 ? (
              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  aria-pressed={!tagFilterId}
                  className={cn(
                    'min-h-6 rounded-full border px-2 py-0.5 text-xs',
                    !tagFilterId
                      ? 'border-slate-800 bg-slate-800 text-white'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-100',
                  )}
                  onClick={() => setTagFilterId('')}
                >
                  {presetTagFilterAllLabel}
                </button>
                {inboxTags.map((tag) => (
                  <button
                    key={tag.id}
                    type="button"
                    aria-pressed={tagFilterId === tag.id}
                    className={cn(
                      'min-h-6 rounded-full border px-2 py-0.5 text-xs',
                      tagFilterId === tag.id
                        ? cn('text-white', !tag.color && 'border-slate-800 bg-slate-800')
                        : cn('bg-white hover:bg-slate-100', !tag.color && 'border-slate-200 text-slate-600'),
                    )}
                    style={tag.color
                      ? (tagFilterId === tag.id
                        ? { borderColor: tag.color, backgroundColor: tag.color }
                        : { borderColor: tag.color, color: tag.color })
                      : undefined}
                    onClick={() => setTagFilterId(tag.id)}
                  >
                    {tag.label}
                  </button>
                ))}
              </div>
            ) : null}
            <div className="flex flex-wrap gap-1.5">
              {visiblePresets.map((preset) => (
                <AppButton
                  key={preset.id}
                  type="button"
                  size="sm"
                  intent={selectedPresetId === preset.id ? 'primary' : 'utility'}
                  onClick={() => applyPreset(preset)}
                >
                  {preset.label}
                </AppButton>
              ))}
            </div>
            {selectedPreset && selectedPreset.tagIds.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1">
                <span className="text-xs text-slate-500">
                  {resolveCultureLabel(t, 'shell.inbox.correspondence.presetLinkedTags', 'Tags')}
                </span>
                {selectedPreset.tagIds.map((tagId) => {
                  const tag = tagById.get(tagId);
                  if (!tag) {
                    return null;
                  }
                  return (
                    <span
                      key={tagId}
                      className={cn(
                        'rounded-full border px-2 py-0.5 text-xs font-semibold',
                        !tag.color && 'border-slate-200 text-slate-600',
                      )}
                      style={tag.color ? { borderColor: tag.color, color: tag.color } : undefined}
                    >
                      {tag.label}
                    </span>
                  );
                })}
              </div>
            ) : null}
          </div>
        ) : null}
        <div
          role="group"
          aria-label={messageBundleLabel}
        >
          <div className="flex flex-col gap-2">
            {mode === 'reply' ? (
              <FormField label={bodyLabel}>
                <UiTextarea
                  size="sm"
                  rows={4}
                  isDisabled={busy}
                  value={body}
                  onChange={(event) => setBody(event.target.value)}
                />
              </FormField>
            ) : (
              <FormField label={noteLabel}>
                <UiTextarea
                  size="sm"
                  rows={3}
                  isDisabled={busy}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                />
              </FormField>
            )}
            {canAttachFiles ? (
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  className="sr-only"
                  onChange={(event) => void handlePickFiles(event.target.files)}
                />
                <div className="flex flex-col gap-2">
                  <div className="flex justify-start">
                    <AppButton
                      type="button"
                      size="sm"
                      intent="utility"
                      disabled={busy || isUploading}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      {isUploading
                        ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                        : <Paperclip className="h-3.5 w-3.5 shrink-0" aria-hidden />}
                      {attachLabel}
                    </AppButton>
                  </div>
                  {attachments.length > 0 ? (
                    <ul className="flex flex-col gap-1">
                      {attachments.map((file) => (
                        <li
                          key={file.id}
                          className="flex items-center justify-between gap-2 text-xs text-slate-700"
                        >
                          <span className="inline-flex min-w-0 items-center gap-1.5">
                            <Paperclip className="h-3 w-3 shrink-0 text-slate-400" aria-hidden />
                            <bdi className="truncate">{file.fileName}</bdi>
                          </span>
                          <button
                            type="button"
                            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                            disabled={busy}
                            aria-label={removeAttachmentLabel}
                            title={removeAttachmentLabel}
                            onClick={() => setAttachments((current) => current.filter((row) => row.id !== file.id))}
                          >
                            <X className="h-3.5 w-3.5" aria-hidden />
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>
        </div>
        {error ? <p role="alert" className="text-xs font-semibold text-rose-600"><bdi>{error}</bdi></p> : null}
      </div>
    </CreateEditModalShell>
  );
};
