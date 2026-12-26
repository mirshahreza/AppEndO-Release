import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiDelete, apiGet, apiPost } from '../client';
import type { AgentStop, AgentStopInput, AgentStopList } from '../contracts/ai/agentStop';
import { DEFAULT_LIST_SEARCH_DEBOUNCE_MS, useDebouncedValue } from '../../lib/useDebouncedValue';
import { fetchUsersList } from './users';

/** #203 — the emergency stop of the assistant (Settings → AI Models → Emergency stop). */

export const aiAgentStopsQueryKeys = { all: ['ai-agent-stops'] as const };

const unwrap = async <T,>(promise: Promise<{ data: unknown; response: Response }>): Promise<T> => {
  const { data, response } = await promise;
  const body = (data ?? {}) as { success?: boolean; error?: string } & T;
  if (!response.ok || !body.success) throw new Error(body.error || response.statusText || 'Request failed.');
  return body;
};

export const useAgentStopsQuery = () => useQuery({
  queryKey: aiAgentStopsQueryKeys.all,
  queryFn: (): Promise<AgentStopList> => unwrap<AgentStopList>(apiGet('/api/ai/agents/stops')),
});

export type AgentStopUser = { id: string; username: string };

/** The users that match what the admin typed. */
export const useAgentStopUsersQuery = (search: string, enabled: boolean) => {
  const debouncedSearch = useDebouncedValue(search, DEFAULT_LIST_SEARCH_DEBOUNCE_MS);
  return useQuery({
    queryKey: [...aiAgentStopsQueryKeys.all, 'users', debouncedSearch],
    queryFn: async ({ signal }): Promise<AgentStopUser[]> => (
      (await fetchUsersList({ search: debouncedSearch || undefined, page: 1, pageSize: 20 }, signal)).items.map((user) => ({ id: String(user.id), username: user.username }))
    ),
    enabled,
  });
};

export function useStopAgentsMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: AgentStopInput) => (await unwrap<{ item: AgentStop }>(apiPost('/api/ai/agents/stops', input))).item,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: aiAgentStopsQueryKeys.all }),
  });
}

export function useLiftAgentStopMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => { await unwrap(apiDelete(`/api/ai/agents/stops/${encodeURIComponent(id)}`)); },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: aiAgentStopsQueryKeys.all }),
  });
}
