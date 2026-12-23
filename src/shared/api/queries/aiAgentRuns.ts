import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { apiGet } from '../client';
import type { AgentRunDetail, AgentRunFilter, AgentRunListPage } from '../contracts/ai/agentRunView';

/** #203 — the runs of the agents for an admin (Settings → AI Models → Agent runs). */

export const aiAgentRunsQueryKeys = { all: ['ai-agent-runs'] as const };

const unwrap = async <T,>(promise: Promise<{ data: unknown; response: Response }>): Promise<T> => {
  const { data, response } = await promise;
  const body = (data ?? {}) as { success?: boolean; error?: string } & T;
  if (!response.ok || !body.success) throw new Error(body.error || response.statusText || 'Request failed.');
  return body;
};

export type AgentRunsQuery = {
  filter: AgentRunFilter;
  work: 'all' | 'chat' | 'background';
  days: number;
  userId: string;
  page: number;
};

export const useAgentRunsQuery = (query: AgentRunsQuery) => useQuery({
  queryKey: [...aiAgentRunsQueryKeys.all, 'list', query],
  queryFn: (): Promise<AgentRunListPage> => {
    const params = new URLSearchParams({ filter: query.filter, days: String(query.days), page: String(query.page) });
    if (query.work !== 'all') params.set('work', query.work);
    if (query.userId) params.set('userId', query.userId);
    return unwrap<AgentRunListPage>(apiGet(`/api/ai/agents/runs?${params.toString()}`));
  },
  placeholderData: keepPreviousData,
});

export const useAgentRunQuery = (runId: string, enabled = true) => useQuery({
  queryKey: [...aiAgentRunsQueryKeys.all, 'one', runId],
  queryFn: async (): Promise<AgentRunDetail> => (
    (await unwrap<{ item: AgentRunDetail }>(apiGet(`/api/ai/agents/runs/${encodeURIComponent(runId)}`))).item
  ),
  enabled,
});
