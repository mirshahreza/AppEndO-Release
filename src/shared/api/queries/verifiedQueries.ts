import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiDelete, apiGet, apiPatch, apiPost } from '../client';
import type {
  SaveVerifiedQueryInput,
  UpdateVerifiedQueryInput,
  VerifiedQuery,
} from '../contracts/verified-queries';

/** #31 decision 16 — the verified-query library (admins and developers). */

export const verifiedQueriesQueryKeys = {
  all: ['verified-queries'] as const,
  list: () => [...verifiedQueriesQueryKeys.all, 'list'] as const,
};

type Envelope = { success: boolean; error?: string };

const unwrap = async <T,>(promise: Promise<{ data: Envelope & T; response: Response }>): Promise<T> => {
  const { data, response } = await promise;
  if (!response.ok || !data?.success) {
    throw new Error(data?.error || response.statusText || 'Request failed.');
  }
  return data;
};

export function useVerifiedQueriesQuery(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: verifiedQueriesQueryKeys.list(),
    queryFn: async () => (await unwrap<{ items: VerifiedQuery[] }>(apiGet('/api/verified-queries'))).items,
    enabled: options?.enabled ?? true,
  });
}

export function useSaveVerifiedQueryMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: SaveVerifiedQueryInput) => (
      await unwrap<{ item: VerifiedQuery }>(apiPost('/api/verified-queries', input))
    ).item,
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: verifiedQueriesQueryKeys.all }); },
  });
}

export function useUpdateVerifiedQueryMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id: number; input: UpdateVerifiedQueryInput }) => (
      await unwrap<{ item: VerifiedQuery }>(apiPatch(`/api/verified-queries/${id}`, input))
    ).item,
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: verifiedQueriesQueryKeys.all }); },
  });
}

export function useDeleteVerifiedQueryMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: number) => { await unwrap<object>(apiDelete(`/api/verified-queries/${id}`)); },
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: verifiedQueriesQueryKeys.all }); },
  });
}
