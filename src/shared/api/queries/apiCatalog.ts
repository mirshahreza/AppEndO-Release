import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiDelete, apiGet, apiPatch, apiPost, apiPut, resolveApiMutationErrorMessage } from '../client';
import type {
  ApiCatalogCallLogPageDto,
  ApiCatalogOperationDto,
  ApiCatalogOperationOverrideInput,
  ApiCatalogQuotaDto,
  ApiCatalogQuotaInput,
  ApiCatalogSettingsDto,
} from '../contracts/api-catalog/types';
import type { DraftChatDescriptionRequest, DraftChatDescriptionResponse } from '../contracts/api-catalog/chatDescription';

/** #321 — Settings → API catalog. */

const ROOT = ['settings', 'api-catalog'] as const;
const settingsKey = [...ROOT, 'settings'] as const;
const operationsKey = [...ROOT, 'operations'] as const;
const callLogKey = (page: number) => [...ROOT, 'call-log', page] as const;
const quotasKey = [...ROOT, 'quotas'] as const;

const unwrap = <T>(result: { data: T; response: Response }, fallback: string): T => {
  if (!result.response.ok) throw new Error(resolveApiMutationErrorMessage(result.data, fallback));
  return result.data;
};

export function useApiCatalogSettingsQuery() {
  return useQuery({
    queryKey: settingsKey,
    queryFn: async () => unwrap(await apiGet<ApiCatalogSettingsDto>('/api/api-catalog/settings'), 'Failed to load API catalog settings.'),
  });
}

export function useApiCatalogOperationsQuery() {
  return useQuery({
    queryKey: operationsKey,
    queryFn: async () => unwrap(
      await apiGet<{ items: ApiCatalogOperationDto[] }>('/api/api-catalog/operations'),
      'Failed to load operations.',
    ).items,
  });
}

export function useApiCatalogCallLogQuery(page: number, pageSize = 25) {
  return useQuery({
    queryKey: callLogKey(page),
    queryFn: async () => unwrap(
      await apiGet<ApiCatalogCallLogPageDto>(`/api/api-catalog/call-log?page=${page}&pageSize=${pageSize}`),
      'Failed to load the call log.',
    ),
  });
}

export function useSetApiCatalogEnabledMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (enabled: boolean) => unwrap(
      await apiPut<ApiCatalogSettingsDto>('/api/api-catalog/settings', { enabled }),
      'Failed to save API catalog settings.',
    ),
    onSuccess: (data) => { client.setQueryData(settingsKey, data); },
  });
}

export function useSetApiCatalogAttachedMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: { catalogId: string; attached: boolean }) => unwrap(
      await apiPatch<ApiCatalogSettingsDto>(
        `/api/api-catalog/catalogs/${encodeURIComponent(input.catalogId)}/attached`,
        { attached: input.attached },
      ),
      'Failed to change the catalog.',
    ),
    onSuccess: (data) => { client.setQueryData(settingsKey, data); },
  });
}

export function useSetApiOperationOverrideMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: { operationId: string } & ApiCatalogOperationOverrideInput) => unwrap(
      await apiPut<ApiCatalogOperationDto>(
        `/api/api-catalog/operations/${encodeURIComponent(input.operationId)}/override`,
        { disabled: input.disabled, risk: input.risk },
      ),
      'Failed to save the operation override.',
    ),
    onSuccess: (updated) => {
      client.setQueryData<ApiCatalogOperationDto[]>(operationsKey, (current) => (
        current?.map((item) => (item.id === updated.id ? updated : item)) ?? current
      ));
    },
  });
}

// #582 — call quotas.

export function useApiCatalogQuotasQuery() {
  return useQuery({
    queryKey: quotasKey,
    queryFn: async () => unwrap(
      await apiGet<{ items: ApiCatalogQuotaDto[] }>('/api/api-catalog/quotas'),
      'Failed to load call quotas.',
    ).items,
  });
}

export function useSaveApiCatalogQuotaMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: { id: string | null; quota: ApiCatalogQuotaInput }) => (input.id
      ? unwrap(
        await apiPut<ApiCatalogQuotaDto>(`/api/api-catalog/quotas/${encodeURIComponent(input.id)}`, input.quota),
        'Failed to save the call quota.',
      )
      : unwrap(await apiPost<ApiCatalogQuotaDto>('/api/api-catalog/quotas', input.quota), 'Failed to create the call quota.')),
    onSuccess: () => client.invalidateQueries({ queryKey: quotasKey }),
  });
}

export function useDeleteApiCatalogQuotaMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      unwrap(await apiDelete<unknown>(`/api/api-catalog/quotas/${encodeURIComponent(id)}`), 'Failed to delete the call quota.');
    },
    onSuccess: () => client.invalidateQueries({ queryKey: quotasKey }),
  });
}

/** #31 (decision 13) — the assistant drafts a runtime API's chat description; nothing is saved. */
export function useDraftChatDescriptionMutation() {
  return useMutation({
    mutationFn: async (request: DraftChatDescriptionRequest) => unwrap(
      await apiPost<DraftChatDescriptionResponse>('/api/api-catalog/draft-description', request),
      'Failed to draft the chat description.',
    ),
  });
}
