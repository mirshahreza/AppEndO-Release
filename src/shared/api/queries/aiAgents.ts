import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiGet, apiPut } from '../client';
import type { AgentCatalogItem, AgentOverride } from '../contracts/ai/agentOverride';

/** #242 — agents and skills and the admin's settings for them (Settings → AI Models → Agents). */

export const aiAgentsQueryKeys = { all: ['ai-agents'] as const };

type Envelope = { success?: boolean; error?: string };

const unwrap = async <T,>(promise: Promise<{ data: unknown; response: Response }>): Promise<T> => {
  const { data, response } = await promise;
  const body = (data ?? {}) as Envelope & T;
  if (!response.ok || !body.success) {
    throw new Error(body.error || response.statusText || 'Request failed.');
  }
  return body;
};

export function useAiAgentsQuery(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: aiAgentsQueryKeys.all,
    queryFn: async (): Promise<AgentCatalogItem[]> => (await unwrap<{ items: AgentCatalogItem[] }>(apiGet('/api/ai/agents'))).items,
    enabled: options?.enabled ?? true,
  });
}

export function useSaveAgentSettingsMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (settings: AgentOverride) => (
      await unwrap<{ settings: AgentOverride }>(apiPut('/api/ai/agents/settings', settings))
    ).settings,
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: aiAgentsQueryKeys.all }); },
  });
}
