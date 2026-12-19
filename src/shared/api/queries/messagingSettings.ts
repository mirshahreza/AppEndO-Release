import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiDelete, apiGet, apiPost, apiPut } from '../client';
import type {
  MessagingChannelInput,
  MessagingChannelKind,
  MessagingChannelView,
  MessagingChannelKey,
  MessagingDefaultsUpdate,
  MessagingChannelOption,
  MessagingRecipientContact,
  MessagingSettingsView,
  MessagingTestResult,
  MessagingTestTarget,
} from '../contracts/messaging/types';

/** #51 / #83 — Settings → Messaging channels and the channel list of the send dialog. */
export const messagingQueryKeys = {
  all: ['messaging-settings'] as const,
  settings: () => [...messagingQueryKeys.all, 'settings'] as const,
  channels: (recipientUserId: number | null) => [...messagingQueryKeys.all, 'channels', recipientUserId ?? 0] as const,
};

type ApiEnvelope = { success?: boolean; error?: string };

const ensureOk = <T extends ApiEnvelope>(data: T, response: Response, fallback: string): T => {
  if (!response.ok || data.success === false) {
    throw new Error(data.error?.trim() || fallback);
  }
  return data;
};

export function useMessagingSettingsQuery(enabled = true) {
  return useQuery({
    queryKey: messagingQueryKeys.settings(),
    queryFn: async ({ signal }) => {
      const { data, response } = await apiGet<ApiEnvelope & { settings: MessagingSettingsView }>('/api/settings/messaging', { signal });
      return ensureOk(data, response, 'Failed to load messaging settings.').settings;
    },
    enabled,
  });
}

/** Sets the default email / push channel and the SMS routing. */
export function useUpdateMessagingDefaultsMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: MessagingDefaultsUpdate) => {
      const { data, response } = await apiPut<ApiEnvelope & { settings: MessagingSettingsView }>('/api/settings/messaging', payload);
      return ensureOk(data, response, 'Failed to save messaging settings.').settings;
    },
    onSuccess: (settings) => {
      queryClient.setQueryData(messagingQueryKeys.settings(), settings);
      void queryClient.invalidateQueries({ queryKey: messagingQueryKeys.all });
    },
  });
}

const channelPath = (kind: MessagingChannelKind, key: string): string => (
  `/api/settings/messaging/channels/${encodeURIComponent(kind)}/${encodeURIComponent(key)}`
);

/** Adds a channel (key null) or replaces one channel's config. */
export function useSaveMessagingChannelMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ key, input }: { key: string | null; input: MessagingChannelInput }) => {
      const { data, response } = key
        ? await apiPut<ApiEnvelope & { channel: MessagingChannelView }>(channelPath(input.kind, key), input)
        : await apiPost<ApiEnvelope & { channel: MessagingChannelView }>('/api/settings/messaging/channels', input);
      return ensureOk(data, response, 'Failed to save the channel.').channel;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: messagingQueryKeys.all });
    },
  });
}

export function useDeleteMessagingChannelMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ kind, key }: { kind: MessagingChannelKind; key: string }) => {
      const { data, response } = await apiDelete<ApiEnvelope>(channelPath(kind, key));
      ensureOk(data, response, 'Failed to delete the channel.');
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: messagingQueryKeys.all });
    },
  });
}

export function useMessagingTestMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (payload: { channel: MessagingChannelKey; to: MessagingTestTarget; title?: string; body?: string }) => {
      const { data, response } = await apiPost<ApiEnvelope & { result: MessagingTestResult }>('/api/settings/messaging/test', payload);
      return ensureOk(data, response, 'The test send failed.').result;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: messagingQueryKeys.settings() });
    },
  });
}

/**
 * Channels switched on in Settings, each with whether it can reach the recipient, plus the
 * recipient's contact details when one is given (admins).
 */
export function useMessagingChannelOptionsQuery(recipientUserId: number | null, enabled = true) {
  return useQuery({
    queryKey: messagingQueryKeys.channels(recipientUserId),
    queryFn: async ({ signal }) => {
      const query = recipientUserId ? `?recipientUserId=${recipientUserId}` : '';
      const { data, response } = await apiGet<ApiEnvelope & { channels: MessagingChannelOption[]; recipient?: MessagingRecipientContact }>(
        `/api/user-message-dispatches/channels${query}`,
        { signal },
      );
      const ok = ensureOk(data, response, 'Failed to load message channels.');
      return { channels: ok.channels, recipient: ok.recipient ?? null };
    },
    enabled,
  });
}
