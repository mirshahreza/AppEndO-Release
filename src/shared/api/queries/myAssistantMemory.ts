import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiDelete, apiGet, apiPost } from '../client';
import type { UserMemory, UserMemoryErrorCode } from '../contracts/ai/userMemory';

/** #31 decision 22 — My assistant memory: the signed-in user's own memories. */

export const myAssistantMemoryQueryKeys = {
  all: ['my-assistant-memory'] as const,
  list: () => [...myAssistantMemoryQueryKeys.all, 'list'] as const,
};

type Envelope = { success: boolean; error?: string; code?: UserMemoryErrorCode };

/** A refused memory request; `code` says why (secret, personal, limit, …) for a translated message. */
export class MyAssistantMemoryError extends Error {
  constructor(message: string, readonly code: UserMemoryErrorCode | null) {
    super(message);
    this.name = 'MyAssistantMemoryError';
  }
}

const unwrap = async <T,>(promise: Promise<{ data: Envelope & T; response: Response }>): Promise<T> => {
  const { data, response } = await promise;
  if (!response.ok || !data?.success) {
    throw new MyAssistantMemoryError(data?.error || response.statusText || 'Request failed.', data?.code ?? null);
  }
  return data;
};

export type MyAssistantMemoryList = { items: UserMemory[]; limit: number };

export function useMyAssistantMemoryQuery(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: myAssistantMemoryQueryKeys.list(),
    queryFn: async (): Promise<MyAssistantMemoryList> => {
      const data = await unwrap<MyAssistantMemoryList>(apiGet('/api/ai/my-memory'));
      return { items: data.items, limit: data.limit };
    },
    enabled: options?.enabled ?? true,
  });
}

export function useAddMyAssistantMemoryMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (text: string) => (
      await unwrap<{ item: UserMemory; created: boolean }>(apiPost('/api/ai/my-memory', { text }))
    ).item,
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: myAssistantMemoryQueryKeys.all }); },
  });
}

export function useDeleteMyAssistantMemoryMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => { await unwrap<object>(apiDelete(`/api/ai/my-memory/${id}`)); },
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: myAssistantMemoryQueryKeys.all }); },
  });
}

export function useClearMyAssistantMemoryMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => (await unwrap<{ deletedCount: number }>(apiDelete('/api/ai/my-memory'))).deletedCount,
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: myAssistantMemoryQueryKeys.all }); },
  });
}
