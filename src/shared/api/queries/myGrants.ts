import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiGet, apiPost } from '../client';
import type { AdminGrant, MyGrant, StartGrantedTaskInput } from '../contracts/ai/delegatedGrant';
import type { WorkflowStepRequest } from '../contracts/ai/workflowAgentStep';

/** #243 — the signed-in user's own permissions for background work. */

export const myGrantsQueryKeys = {
  all: ['my-grants'] as const,
  list: () => [...myGrantsQueryKeys.all, 'list'] as const,
  requests: () => [...myGrantsQueryKeys.all, 'requests'] as const,
};

/** Root key of `mySchedules.ts`: work and its permission change together. */
export const mySchedulesRootKey = ['my-schedules'] as const;

export const unwrap = async <T,>(promise: Promise<{ data: { success: boolean; error?: string } & T; response: Response }>): Promise<T> => {
  const { data, response } = await promise;
  if (!response.ok || !data?.success) throw new Error(data?.error || response.statusText || 'Request failed.');
  return data;
};

/** The user confirmed a proposal card: saves the permission and starts the task. */
export const startGrantedTask = async (input: StartGrantedTaskInput): Promise<MyGrant> => (
  await unwrap<{ item: MyGrant }>(apiPost('/api/ai/my-grants', input))
).item;

export function useMyGrantsQuery(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: myGrantsQueryKeys.list(),
    queryFn: async (): Promise<MyGrant[]> => (await unwrap<{ items: MyGrant[] }>(apiGet('/api/ai/my-grants'))).items,
    enabled: options?.enabled ?? true,
  });
}

/** #203 — workflows that ask for the user's permission. */
export function useWorkflowStepRequestsQuery(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: myGrantsQueryKeys.requests(),
    queryFn: async (): Promise<WorkflowStepRequest[]> => (await unwrap<{ items: WorkflowStepRequest[] }>(apiGet('/api/ai/my-grants/requests'))).items,
    enabled: options?.enabled ?? true,
  });
}

export function useAnswerWorkflowStepMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, answer }: { id: string; answer: 'allow' | 'refuse' }) => {
      await unwrap<object>(apiPost(`/api/ai/my-grants/requests/${id}/${answer}`, {}));
    },
    onSettled: () => { void queryClient.invalidateQueries({ queryKey: myGrantsQueryKeys.all }); },
  });
}

function useGrantChange(action: 'renew' | 'revoke') {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => { await unwrap<object>(apiPost(`/api/ai/my-grants/${id}/${action}`, {})); },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: myGrantsQueryKeys.all });
      // The work under the permission changes with it.
      void queryClient.invalidateQueries({ queryKey: mySchedulesRootKey });
    },
  });
}

/** The admin's side: whose permissions exist and in what state, never what the work is. */
export const ADMIN_GRANTS_SHOWN = 200;
const adminGrantsQueryKey = ['admin-ai-grants'] as const;

export function useAdminGrantsQuery(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: adminGrantsQueryKey,
    queryFn: async () => unwrap<{ items: AdminGrant[]; totalCount: number }>(apiGet(`/api/ai/grants?pageSize=${ADMIN_GRANTS_SHOWN}`)),
    enabled: options?.enabled ?? true,
  });
}

export function useEndGrantAsAdminMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => { await unwrap<object>(apiPost(`/api/ai/grants/${id}/revoke`, {})); },
    onSettled: () => { void queryClient.invalidateQueries({ queryKey: adminGrantsQueryKey }); },
  });
}

export const useRenewMyGrantMutation = () => useGrantChange('renew');
export const useRevokeMyGrantMutation = () => useGrantChange('revoke');
