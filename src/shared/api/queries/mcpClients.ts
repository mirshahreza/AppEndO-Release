import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiGet, apiPost } from '../client';
import type { AdminMcpClient, CreateMcpClientInput, MyMcpClient, MyMcpClientsResponse } from '../contracts/ai/mcpClient';
import { unwrap } from './myGrants';

/** #203 — keys of outside programs (inbound MCP): the user's own, and all of them for an admin. */

const mcpClientsRootKey = ['mcp-clients'] as const;
export const ADMIN_MCP_CLIENTS_SHOWN = 200;

export const useMyMcpClientsQuery = (options?: { enabled?: boolean }) => useQuery({
  queryKey: [...mcpClientsRootKey, 'mine'],
  queryFn: () => unwrap<MyMcpClientsResponse>(apiGet('/api/ai/my-mcp-clients')),
  enabled: options?.enabled ?? true,
});

export function useCreateMyMcpClientMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateMcpClientInput) => unwrap<{ item: MyMcpClient; key: string }>(apiPost('/api/ai/my-mcp-clients', input)),
    // The answer holds the secret: it is not kept in the cache.
    gcTime: 0,
    onSettled: () => { void queryClient.invalidateQueries({ queryKey: mcpClientsRootKey }); },
  });
}

const useRevoke = (path: string) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => { await unwrap<object>(apiPost(`${path}/${encodeURIComponent(id)}/revoke`, {})); },
    onSettled: () => { void queryClient.invalidateQueries({ queryKey: mcpClientsRootKey }); },
  });
};

export const useRevokeMyMcpClientMutation = () => useRevoke('/api/ai/my-mcp-clients');
export const useRevokeMcpClientAsAdminMutation = () => useRevoke('/api/ai/mcp-clients');

export const useAdminMcpClientsQuery = () => useQuery({
  queryKey: [...mcpClientsRootKey, 'all'],
  queryFn: () => unwrap<{ items: AdminMcpClient[]; totalCount: number }>(apiGet(`/api/ai/mcp-clients?pageSize=${ADMIN_MCP_CLIENTS_SHOWN}`)),
});
