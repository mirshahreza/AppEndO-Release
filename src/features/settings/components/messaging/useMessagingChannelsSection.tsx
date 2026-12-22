import { useCallback, useMemo, useState } from 'react';
import { formatDeleteErrorMessage } from '../../../../shared/api/mutationErrorMessage';
import {
  DEFAULT_EMAIL_SMTP,
  DEFAULT_PUSH_TOPIC_NAMESPACE,
  HTTP_CHANNEL_TIMEOUT_DEFAULT_MS,
} from '../../../../shared/api/contracts/messaging/constants';
import { messagingChannelKey } from '../../../../shared/api/contracts/messaging/normalizers';
import type {
  EmailSmtpConfig,
  HttpChannelInput,
  HttpChannelView,
  MessagingChannelInput,
  MessagingChannelKey,
  MessagingChannelKind,
  MessagingChannelView,
  MessagingTestResult,
  MessagingTestTarget,
} from '../../../../shared/api/contracts/messaging/types';
import {
  useDeleteMessagingChannelMutation,
  useMessagingSettingsQuery,
  useMessagingTestMutation,
  useSaveMessagingChannelMutation,
  useUpdateMessagingDefaultsMutation,
} from '../../../../shared/api/queries/messagingSettings';
import type { MessagingDefaultsUpdate } from '../../../../shared/api/contracts/messaging/types';
import { useSettingsFormT } from '../../../../shared/settings/useSettingsFormT';

type ToastState = { type: 'success' | 'error'; text: string } | null;

/** Kinds an admin can add (there is one in-app channel). */
export const ADDABLE_CHANNEL_KINDS = ['EMAIL', 'PUSH', 'HTTP'] as const;
export type AddableChannelKind = (typeof ADDABLE_CHANNEL_KINDS)[number];

/** HTTP part of the channel form: the API input plus whether each secret already has a stored value. */
export type HttpChannelDraft = Omit<HttpChannelInput, 'secrets'> & {
  secrets: Array<{ name: string; value: string; hasValue: boolean }>;
};

/** Channel form draft for every kind; only the fields of `kind` are sent. */
export type ChannelDraft = HttpChannelDraft & {
  kind: MessagingChannelKind;
  topicNamespace: string;
  /** New Firebase service account JSON; empty keeps the stored one. */
  serviceAccountJson: string;
  /** Email channel SMTP. */
  smtp: EmailSmtpConfig;
  /** New SMTP password; empty keeps the stored one. */
  smtpPass: string;
  /** A password is stored for this email channel. */
  smtpHasPassword: boolean;
  /** Remove the stored SMTP password on save. */
  smtpClearPassword: boolean;
};

const EMPTY_DRAFT: ChannelDraft = {
  kind: 'HTTP',
  name: '',
  enabled: true,
  topicNamespace: DEFAULT_PUSH_TOPIC_NAMESPACE,
  serviceAccountJson: '',
  smtp: DEFAULT_EMAIL_SMTP,
  smtpPass: '',
  smtpHasPassword: false,
  smtpClearPassword: false,
  method: 'POST',
  urlTemplate: 'https://',
  headers: [],
  bodyFormat: 'json',
  bodyTemplate: '{"to":"{recipient.mobile}","text":"{body}"}',
  recipientField: 'mobile',
  success: { jsonPath: '', equals: '' },
  timeoutMs: HTTP_CHANNEL_TIMEOUT_DEFAULT_MS,
  secrets: [],
};

const draftFromChannel = (channel: MessagingChannelView): ChannelDraft => {
  const base: ChannelDraft = { ...EMPTY_DRAFT, kind: channel.kind, name: channel.name, enabled: channel.enabled };
  if (channel.kind === 'PUSH') return { ...base, topicNamespace: channel.topicNamespace };
  if (channel.kind === 'EMAIL') return { ...base, smtp: { ...channel.smtp }, smtpHasPassword: channel.hasPassword };
  if (channel.kind !== 'HTTP') return base;
  return {
    ...base,
    method: channel.method,
    urlTemplate: channel.urlTemplate,
    headers: channel.headers.map((header) => ({ ...header })),
    bodyFormat: channel.bodyFormat,
    bodyTemplate: channel.bodyTemplate,
    recipientField: channel.recipientField,
    success: { ...channel.success },
    timeoutMs: channel.timeoutMs,
    secrets: channel.secrets.map((secret) => ({ name: secret.name, value: '', hasValue: secret.hasValue })),
  };
};

const inputFromDraft = (draft: ChannelDraft): MessagingChannelInput => {
  const name = draft.name.trim();
  switch (draft.kind) {
    case 'IN_APP':
      return { kind: 'IN_APP', name, enabled: draft.enabled };
    case 'EMAIL':
      return {
        kind: 'EMAIL',
        name,
        enabled: draft.enabled,
        smtp: {
          host: draft.smtp.host.trim(),
          port: draft.smtp.port,
          secure: draft.smtp.secure,
          user: draft.smtp.user.trim(),
          fromEmail: draft.smtp.fromEmail.trim(),
          fromName: draft.smtp.fromName.trim(),
        },
        smtpPass: draft.smtpPass,
        clearPassword: draft.smtpClearPassword,
      };
    case 'PUSH':
      return {
        kind: 'PUSH',
        name,
        enabled: draft.enabled,
        topicNamespace: draft.topicNamespace.trim(),
        serviceAccountJson: draft.serviceAccountJson.trim(),
      };
    case 'HTTP':
      return {
        kind: 'HTTP',
        name,
        enabled: draft.enabled,
        method: draft.method,
        urlTemplate: draft.urlTemplate,
        headers: draft.headers,
        bodyFormat: draft.bodyFormat,
        bodyTemplate: draft.bodyTemplate,
        recipientField: draft.recipientField,
        success: draft.success,
        timeoutMs: draft.timeoutMs,
        secrets: draft.secrets.map((secret) => ({ name: secret.name.trim(), value: secret.value })),
      };
  }
};

/** Which target field a channel's test asks for. */
export type MessagingTestTargetKind = 'email' | 'mobile' | 'topic' | 'user';
const TEST_TARGET_KINDS: readonly MessagingTestTargetKind[] = ['mobile', 'email', 'topic', 'user'];

/** Test send form: the channels to test on, one target per kind of target they need, the message. */
export type MessagingTestDraft = {
  channels: MessagingChannelKey[];
  targets: Partial<Record<MessagingTestTargetKind, string>>;
  title: string;
  body: string;
};

/** One channel's answer to a test send. */
export type MessagingTestOutcome = {
  channel: MessagingChannelKey;
  name: string;
  result: MessagingTestResult | null;
  error: string | null;
};

/** SMS routing form: an empty channel key means none. */
export type SmsRoutingDraft = { channelKey: string; prefixRoutes: Array<{ prefix: string; channelKey: string }> };

/** Whether a channel can be marked default (EMAIL, PUSH, or an HTTP channel that sends to mobile, for SMS). */
export const canBeDefault = (channel: MessagingChannelView): boolean => (
  channel.kind === 'EMAIL' || channel.kind === 'PUSH' || (channel.kind === 'HTTP' && channel.recipientField === 'mobile')
);

const testTargetKindOf = (channel: MessagingChannelView): MessagingTestTargetKind | null => {
  switch (channel.kind) {
    case 'IN_APP':
      return null;
    case 'EMAIL':
      return 'email';
    case 'PUSH':
      return 'topic';
    case 'HTTP':
      return channel.recipientField === 'email' ? 'email' : channel.recipientField === 'mobile' ? 'mobile' : 'user';
  }
};

const testTargetOf = (targetKind: MessagingTestTargetKind, raw: string | undefined): MessagingTestTarget | null => {
  const value = (raw ?? '').trim();
  if (!value) return null;
  if (targetKind === 'user') {
    const userId = Number(value);
    return Number.isInteger(userId) && userId > 0 ? { userId } : null;
  }
  if (targetKind === 'email') return { email: value };
  if (targetKind === 'topic') return { topic: value };
  return { mobile: value };
};

/** The channel editor: the Add wizard (kind, then details) or the edit dialog (details only). */
type EditorState = {
  mode: 'create' | 'edit';
  key: string | null;
  /** Wizard step: 0 = kind, 1 = details. Edit is always details. */
  step: number;
  draft: ChannelDraft;
  error: string;
};

export function useMessagingChannelsSection(options?: { enabled?: boolean }) {
  const t = useSettingsFormT();
  const enabled = options?.enabled ?? true;
  const settingsQuery = useMessagingSettingsQuery(enabled);
  const updateDefaults = useUpdateMessagingDefaultsMutation();
  const saveChannel = useSaveMessagingChannelMutation();
  const deleteChannel = useDeleteMessagingChannelMutation();
  const testMutation = useMessagingTestMutation();

  const [toast, setToast] = useState<ToastState>(null);
  const showToast = useCallback((next: ToastState) => {
    setToast(next);
    if (next) window.setTimeout(() => setToast(null), 3500);
  }, []);

  const channels = useMemo(() => settingsQuery.data?.channels ?? [], [settingsQuery.data?.channels]);
  const defaults = settingsQuery.data?.defaults ?? { email: null, push: null };
  const sms = settingsQuery.data?.sms ?? { channelKey: null, prefixRoutes: [] };
  const channelsOfKind = useCallback(
    (kind: MessagingChannelKind) => channels.filter((channel) => channel.kind === kind),
    [channels],
  );
  const httpChannels = useMemo(
    () => channels.filter((channel): channel is HttpChannelView => channel.kind === 'HTTP'),
    [channels],
  );
  const smsCapableChannels = useMemo(() => httpChannels.filter((channel) => channel.recipientField === 'mobile'), [httpChannels]);
  const httpChannelName = useCallback(
    (key: string | null) => (key ? httpChannels.find((channel) => channel.key === key)?.name ?? key : null),
    [httpChannels],
  );

  /** Whether the channel is the default of its kind (SMS default for HTTP). */
  const isDefault = useCallback((channel: MessagingChannelView): boolean => {
    if (channel.kind === 'EMAIL') return defaults.email === channel.key;
    if (channel.kind === 'PUSH') return defaults.push === channel.key;
    if (channel.kind === 'HTTP') return sms.channelKey === channel.key;
    return false;
  }, [defaults.email, defaults.push, sms.channelKey]);

  const saveDefaults = useCallback(async (update: MessagingDefaultsUpdate): Promise<boolean> => {
    try {
      await updateDefaults.mutateAsync(update);
      showToast({ type: 'success', text: t('settings.forms.messaging.saved') });
      return true;
    } catch (error) {
      showToast({ type: 'error', text: formatDeleteErrorMessage(error, t, 'settings.forms.messaging.saveFailed') });
      return false;
    }
  }, [showToast, t, updateDefaults]);

  const setAsDefault = useCallback((channel: MessagingChannelView) => {
    if (channel.kind === 'EMAIL') return saveDefaults({ defaultEmail: channel.key });
    if (channel.kind === 'PUSH') return saveDefaults({ defaultPush: channel.key });
    if (channel.kind === 'HTTP') return saveDefaults({ sms: { channelKey: channel.key, prefixRoutes: sms.prefixRoutes } });
    return Promise.resolve(false);
  }, [saveDefaults, sms.prefixRoutes]);

  // --- SMS routing rules ---
  const [smsOpen, setSmsOpen] = useState(false);
  const [smsDraft, setSmsDraft] = useState<SmsRoutingDraft>({ channelKey: '', prefixRoutes: [] });
  const [smsError, setSmsError] = useState('');
  const openSms = useCallback(() => {
    setSmsDraft({ channelKey: sms.channelKey ?? '', prefixRoutes: sms.prefixRoutes.map((route) => ({ ...route })) });
    setSmsError('');
    setSmsOpen(true);
  }, [sms]);
  const saveSms = useCallback(async () => {
    const prefixRoutes = smsDraft.prefixRoutes
      .map((route) => ({ prefix: route.prefix.trim(), channelKey: route.channelKey }))
      .filter((route) => route.prefix || route.channelKey);
    if (prefixRoutes.some((route) => !route.prefix || !route.channelKey)) {
      setSmsError(t('settings.forms.messaging.sms.routeIncomplete'));
      return;
    }
    try {
      await updateDefaults.mutateAsync({ sms: { channelKey: smsDraft.channelKey, prefixRoutes } });
      setSmsOpen(false);
      showToast({ type: 'success', text: t('settings.forms.messaging.saved') });
    } catch (error) {
      setSmsError(formatDeleteErrorMessage(error, t, 'settings.dialog.saveFailed'));
    }
  }, [showToast, smsDraft, t, updateDefaults]);

  // --- Add wizard / edit dialog ---
  const [editor, setEditor] = useState<EditorState | null>(null);
  const openAdd = useCallback((kind?: AddableChannelKind) => {
    setEditor({ mode: 'create', key: null, step: kind ? 1 : 0, draft: { ...EMPTY_DRAFT, kind: kind ?? 'EMAIL' }, error: '' });
  }, []);
  const openEdit = useCallback((channel: MessagingChannelView) => {
    setEditor({ mode: 'edit', key: channel.key, step: 1, draft: draftFromChannel(channel), error: '' });
  }, []);
  const isSavingChannel = saveChannel.isPending;
  const closeEditor = useCallback(() => {
    if (!isSavingChannel) setEditor(null);
  }, [isSavingChannel]);
  const setEditorStep = useCallback((step: number) => setEditor((current) => (current ? { ...current, step, error: '' } : current)), []);
  const setDraft = useCallback((draft: ChannelDraft) => setEditor((current) => (current ? { ...current, draft } : current)), []);
  const setDraftKind = useCallback((kind: AddableChannelKind) => setEditor((current) => (
    current ? { ...current, draft: { ...EMPTY_DRAFT, kind, name: current.draft.name } } : current
  )), []);
  const saveEditor = useCallback(async () => {
    if (!editor || saveChannel.isPending) return;
    const draft = editor.draft;
    if (!draft.name.trim()) {
      setEditor({ ...editor, error: t('settings.forms.messaging.channel.nameRequired') });
      return;
    }
    if (draft.kind === 'HTTP') {
      const missing = draft.secrets.find((secret) => !secret.value && !secret.hasValue);
      if (missing) {
        setEditor({ ...editor, error: t('settings.forms.messaging.http.secretValueRequired', { name: missing.name || '?' }) });
        return;
      }
    }
    try {
      await saveChannel.mutateAsync({ key: editor.key, input: inputFromDraft(draft) });
      setEditor(null);
      showToast({ type: 'success', text: t('settings.forms.messaging.saved') });
    } catch (error) {
      setEditor({ ...editor, error: formatDeleteErrorMessage(error, t, 'settings.dialog.saveFailed') });
    }
  }, [editor, saveChannel, showToast, t]);
  /** The channel being edited, for its stored state (push credential, secrets). */
  const editingChannel = useMemo(
    () => (editor?.key ? channels.find((channel) => channel.kind === editor.draft.kind && channel.key === editor.key) ?? null : null),
    [channels, editor?.draft.kind, editor?.key],
  );

  // --- delete ---
  const [deleteTarget, setDeleteTarget] = useState<MessagingChannelView | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const confirmDelete = useCallback(async () => {
    if (!deleteTarget) return;
    setDeleteError(null);
    try {
      await deleteChannel.mutateAsync({ kind: deleteTarget.kind, key: deleteTarget.key });
      setDeleteTarget(null);
      setDeleteError(null);
      showToast({ type: 'success', text: t('settings.forms.messaging.channel.deleted') });
    } catch (error) {
      setDeleteError(formatDeleteErrorMessage(error, t));
    }
  }, [deleteChannel, deleteTarget, showToast, t]);

  // --- test send: one or more channels, picked in the shared channel tree ---
  const testableChannels = useMemo(
    () => channels.filter((channel) => testTargetKindOf(channel) !== null),
    [channels],
  );
  const testChannelOf = useCallback(
    (key: MessagingChannelKey) => testableChannels.find((channel) => messagingChannelKey(channel.kind, channel.key) === key),
    [testableChannels],
  );
  const [testOpen, setTestOpen] = useState(false);
  const [testDraft, setTestDraft] = useState<MessagingTestDraft>({ channels: [], targets: {}, title: '', body: '' });
  const [testOutcomes, setTestOutcomes] = useState<MessagingTestOutcome[] | null>(null);
  const [testError, setTestError] = useState('');
  const [isTesting, setIsTesting] = useState(false);
  const openTest = useCallback((channel: MessagingChannelView) => {
    if (!testTargetKindOf(channel)) return;
    setTestDraft({
      channels: [messagingChannelKey(channel.kind, channel.key)],
      targets: {},
      title: t('settings.forms.messaging.test.defaultTitle'),
      body: t('settings.forms.messaging.test.defaultBody'),
    });
    setTestOutcomes(null);
    setTestError('');
    setTestOpen(true);
  }, [t]);
  const closeTest = useCallback(() => setTestOpen(false), []);
  /** The target fields the picked channels need, in a fixed order. */
  const testTargetKinds = useMemo(() => {
    const needed = new Set(testDraft.channels
      .map((key) => testChannelOf(key))
      .map((channel) => (channel ? testTargetKindOf(channel) : null)));
    return TEST_TARGET_KINDS.filter((kind) => needed.has(kind));
  }, [testChannelOf, testDraft.channels]);
  const runTest = useCallback(async () => {
    const picked = testDraft.channels
      .map((key) => testChannelOf(key))
      .filter((channel): channel is MessagingChannelView => Boolean(channel));
    if (picked.length === 0) {
      setTestError(t('settings.forms.messaging.test.channelsRequired'));
      return;
    }
    if (testTargetKinds.some((kind) => !testTargetOf(kind, testDraft.targets[kind]))) {
      setTestError(t('settings.forms.messaging.test.targetRequired'));
      return;
    }
    setTestError('');
    setTestOutcomes(null);
    setIsTesting(true);
    const outcomes: MessagingTestOutcome[] = [];
    for (const channel of picked) {
      const key = messagingChannelKey(channel.kind, channel.key);
      const targetKind = testTargetKindOf(channel) as MessagingTestTargetKind;
      const to = testTargetOf(targetKind, testDraft.targets[targetKind]) as MessagingTestTarget;
      try {
        const result = await testMutation.mutateAsync({ channel: key, to, title: testDraft.title, body: testDraft.body });
        outcomes.push({ channel: key, name: channel.name, result, error: null });
      } catch (error) {
        outcomes.push({ channel: key, name: channel.name, result: null, error: formatDeleteErrorMessage(error, t, 'settings.forms.messaging.test.failed') });
      }
      setTestOutcomes([...outcomes]);
    }
    setIsTesting(false);
  }, [t, testChannelOf, testDraft, testMutation, testTargetKinds]);

  return {
    settingsQuery,
    settings: settingsQuery.data ?? null,
    channels,
    channelsOfKind,
    sms,
    toast,
    isSavingDefaults: updateDefaults.isPending,
    isDefault,
    setAsDefault,
    smsOpen,
    smsDraft,
    setSmsDraft,
    smsError,
    openSms,
    closeSms: () => setSmsOpen(false),
    saveSms,
    smsCapableChannels,
    httpChannelName,
    editor,
    editingChannel,
    isSavingChannel,
    openAdd,
    openEdit,
    closeEditor,
    setEditorStep,
    setDraft,
    setDraftKind,
    saveEditor,
    deleteTarget,
    deleteError,
    isDeletingChannel: deleteChannel.isPending,
    setDeleteTarget: (channel: MessagingChannelView | null) => {
      setDeleteError(null);
      setDeleteTarget(channel);
    },
    confirmDelete,
    testOpen,
    testableChannels,
    testDraft,
    setTestDraft,
    testTargetKinds,
    testOutcomes,
    testError,
    isTesting,
    canTest: (channel: MessagingChannelView) => testTargetKindOf(channel) !== null,
    openTest,
    closeTest,
    runTest,
  };
}

export type MessagingChannelsSectionModel = ReturnType<typeof useMessagingChannelsSection>;
