import { useQuery } from '@tanstack/react-query';
import { apiGet } from '../client';
import type {
  ProposalOutcomeSummary,
  ProposalOutcomeSummaryResponse,
} from '../contracts/ai/proposalOutcomeTypes';

const proposalOutcomeQueryKeys = {
  summary: (days: number) => ['endo-proposal-outcomes', 'summary', days] as const,
};

async function fetchProposalOutcomeSummary(days: number, signal?: AbortSignal): Promise<ProposalOutcomeSummary> {
  const { data, response } = await apiGet<ProposalOutcomeSummaryResponse | { error?: string }>(
    `/api/ai/admin/proposal-outcomes/summary?days=${days}`,
    { signal },
  );
  if (!response.ok || !data || !('success' in data) || !data.success) {
    const error = data && 'error' in data && typeof data.error === 'string' ? data.error : '';
    throw new Error(error || `Failed to load proposal outcomes (HTTP ${response.status}).`);
  }
  return data;
}

/** Admin summary of EndO proposal outcomes (#331 P1/P4). */
export function useProposalOutcomeSummaryQuery(days: number, enabled = true) {
  return useQuery({
    queryKey: proposalOutcomeQueryKeys.summary(days),
    queryFn: ({ signal }) => fetchProposalOutcomeSummary(days, signal),
    enabled,
    staleTime: 20_000,
  });
}
