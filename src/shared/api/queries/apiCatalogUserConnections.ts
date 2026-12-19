import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiDelete, apiGet, apiPost, resolveApiMutationErrorMessage } from '../client';
import type {
  ApiCatalogOAuthSessionStatus,
  ApiCatalogUserConnectionDto,
  ApiCatalogUserConnectionFamilyDto,
} from '../contracts/api-catalog/types';
import type { ApiCatalogConnectionEnvironment } from '../contracts/api-catalog/types';

const ROOT = ['settings', 'api-my-connections'] as const;
const familiesKey = [...ROOT, 'families'] as const;
const connectionsKey = [...ROOT, 'connections'] as const;

const unwrap = <T>(result: { data: T; response: Response }, fallback: string): T => {
  if (!result.response.ok) throw new Error(resolveApiMutationErrorMessage(result.data, fallback));
  return result.data;
};

export function useApiCatalogUserFamiliesQuery() {
  return useQuery({
    queryKey: familiesKey,
    queryFn: async () => unwrap(
      await apiGet<{ items: ApiCatalogUserConnectionFamilyDto[] }>('/api/api-catalog/user/connection-families'),
      'Failed to load connection families.',
    ).items,
  });
}

export function useApiCatalogUserConnectionsQuery() {
  return useQuery({
    queryKey: connectionsKey,
    queryFn: async () => unwrap(
      await apiGet<{ items: ApiCatalogUserConnectionDto[] }>('/api/api-catalog/user/connections'),
      'Failed to load your connections.',
    ).items,
  });
}

export function useDisconnectApiCatalogConnectionMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (connectionId: string) => {
      const result = await apiDelete(`/api/api-catalog/user/connections/${encodeURIComponent(connectionId)}`);
      if (!result.response.ok) {
        throw new Error(resolveApiMutationErrorMessage(result.data, 'Failed to disconnect.'));
      }
    },
    onSuccess: () => { client.invalidateQueries({ queryKey: connectionsKey }); },
  });
}

export function useConnectApiCatalogApiKeyMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      familyId: string;
      environment: ApiCatalogConnectionEnvironment;
      apiKey: string;
      label?: string | null;
    }) => unwrap(
      await apiPost<ApiCatalogUserConnectionDto>('/api/api-catalog/user/connections/api-key', input),
      'Failed to save the API key.',
    ),
    onSuccess: () => { client.invalidateQueries({ queryKey: connectionsKey }); },
  });
}

export async function startApiCatalogOAuthFlow(
  familyId: string,
  environment: ApiCatalogConnectionEnvironment,
): Promise<{ authorizeUrl: string; sessionId: string }> {
  return unwrap(
    await apiPost<{ authorizeUrl: string; sessionId: string }>(
      `/api/api-catalog/user/oauth/${encodeURIComponent(familyId)}/start?environment=${environment}`,
      {},
    ),
    'Failed to start OAuth.',
  );
}

export async function pollApiCatalogOAuthSession(sessionId: string): Promise<ApiCatalogOAuthSessionStatus> {
  return unwrap(
    await apiGet<{ session: ApiCatalogOAuthSessionStatus }>(
      `/api/api-catalog/user/oauth/session/${encodeURIComponent(sessionId)}`,
    ),
    'Failed to read OAuth session.',
  ).session;
}