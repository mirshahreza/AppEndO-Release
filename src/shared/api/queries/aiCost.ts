import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiGet, apiPut } from '../client';
import type { AiBudgetRule, AiCostSummary } from '../contracts/ai/aiCost';

/** #31 decision 28 — cost dashboard and budget rules (Settings → AI Models, admins). */

export const aiCostQueryKeys = {
  all: ['ai-cost'] as const,
  summary: (from: string, to: string) => [...aiCostQueryKeys.all, 'summary', from, to] as const,
  budgets: () => [...aiCostQueryKeys.all, 'budgets'] as const,
};

type Envelope = { success?: boolean; error?: string };

const unwrap = async <T,>(promise: Promise<{ data: unknown; response: Response }>): Promise<T> => {
  const { data, response } = await promise;
  const body = (data ?? {}) as Envelope & T;
  if (!response.ok || !body.success) {
    throw new Error(body.error || response.statusText || 'Request failed.');
  }
  return body;
};

export function useAiCostSummaryQuery(range: { from: string; to: string }, options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: aiCostQueryKeys.summary(range.from, range.to),
    queryFn: async (): Promise<AiCostSummary> => {
      const params = new URLSearchParams();
      if (range.from) params.set('from', range.from);
      if (range.to) params.set('to', range.to);
      const query = params.toString();
      return (await unwrap<{ summary: AiCostSummary }>(apiGet(`/api/ai/cost${query ? `?${query}` : ''}`))).summary;
    },
    enabled: options?.enabled ?? true,
  });
}

export function useAiBudgetsQuery(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: aiCostQueryKeys.budgets(),
    queryFn: async (): Promise<AiBudgetRule[]> => (await unwrap<{ rules: AiBudgetRule[] }>(apiGet('/api/ai/budgets'))).rules,
    enabled: options?.enabled ?? true,
  });
}

export function useReplaceAiBudgetsMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (rules: AiBudgetRule[]) => (
      await unwrap<{ rules: AiBudgetRule[] }>(apiPut('/api/ai/budgets', { rules }))
    ).rules,
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: aiCostQueryKeys.all }); },
  });
}
