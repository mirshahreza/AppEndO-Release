import { useQuery } from '@tanstack/react-query';

import type { VerticalMembershipStatusIdMap } from '../../app/platform/clientVerticalLeftoverBridge';
import { apiGet } from '../api/client';

export const verticalMembershipStatusIdsQueryKey = ['vertical', 'membership', 'status-ids'] as const;

export async function fetchVerticalMembershipStatusIds(): Promise<VerticalMembershipStatusIdMap> {
  const { data, response } = await apiGet<{ success?: boolean; data?: VerticalMembershipStatusIdMap }>(
    '/api/vertical-product/membership/status-ids',
  );
  if (!response.ok || !data?.success) {
    throw new Error('Could not load membership status map.');
  }
  return data.data ?? {};
}

export function useVerticalMembershipStatusIds(enabled = true) {
  return useQuery({
    queryKey: verticalMembershipStatusIdsQueryKey,
    enabled,
    queryFn: fetchVerticalMembershipStatusIds,
    staleTime: 300_000,
    gcTime: 1_800_000,
  });
}