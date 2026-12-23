import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiDelete, apiGet, apiPost } from '../client';
import type { MyBackgroundTask, MyScheduledAction, ScheduledRun } from '../contracts/ai/scheduledAction';
import { myGrantsQueryKeys, mySchedulesRootKey, unwrap } from './myGrants';

/** #203 — the signed-in user's own work left for later or for the background. */

export const mySchedulesQueryKeys = {
  all: mySchedulesRootKey,
  list: () => [...mySchedulesQueryKeys.all, 'list'] as const,
  tasks: () => [...mySchedulesQueryKeys.all, 'tasks'] as const,
  one: (id: string) => [...mySchedulesQueryKeys.all, 'one', id] as const,
};

/** Work goes on while the list is open. */
const REFRESH_MS = 15_000;

export function useMySchedulesQuery() {
  return useQuery({
    queryKey: mySchedulesQueryKeys.list(),
    queryFn: async () => (await unwrap<{ items: MyScheduledAction[] }>(apiGet('/api/ai/my-schedules'))).items,
    refetchInterval: REFRESH_MS,
  });
}

export function useMyBackgroundTasksQuery() {
  return useQuery({
    queryKey: mySchedulesQueryKeys.tasks(),
    queryFn: async () => (await unwrap<{ items: MyBackgroundTask[] }>(apiGet('/api/ai/my-schedules/tasks'))).items,
    refetchInterval: REFRESH_MS,
  });
}

/** One action with its last runs and their results. */
export function useMyScheduleQuery(id: string) {
  return useQuery({
    queryKey: mySchedulesQueryKeys.one(id),
    queryFn: async () => (await unwrap<{ item: MyScheduledAction & { runs: ScheduledRun[] } }>(apiGet(`/api/ai/my-schedules/${id}`))).item,
  });
}

export type MyWorkChange = { id: string; action: 'pause' | 'resume' | 'stop' | 'delete' | 'stopTask' };

export function useChangeMyWorkMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, action }: MyWorkChange) => {
      if (action === 'delete') await unwrap<object>(apiDelete(`/api/ai/my-schedules/${id}`));
      else if (action === 'stopTask') await unwrap<object>(apiPost(`/api/ai/my-schedules/tasks/${id}/stop`, {}));
      else await unwrap<object>(apiPost(`/api/ai/my-schedules/${id}/${action}`, {}));
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: mySchedulesQueryKeys.all });
      // Ending work ends its permission.
      void queryClient.invalidateQueries({ queryKey: myGrantsQueryKeys.all });
    },
  });
}
