import { useQuery } from '@tanstack/react-query';
import { apiGet } from '../client';
import type { ReleaseChangelogPayload, ReleaseInfoPayload } from '../contracts/releaseInfo/types';

const releaseInfoQueryKeys = {
  all: ['release-info'] as const,
  changelog: ['release-info', 'changelog'] as const,
};

export function useReleaseInfoQuery(enabled: boolean) {
  return useQuery({
    queryKey: releaseInfoQueryKeys.all,
    enabled,
    queryFn: async () => {
      const { data } = await apiGet<ReleaseInfoPayload>('/api/release-info');
      return data;
    },
    staleTime: 60_000,
  });
}

export function useReleaseChangelogQuery(enabled: boolean) {
  return useQuery({
    queryKey: releaseInfoQueryKeys.changelog,
    enabled,
    queryFn: async () => {
      const { data } = await apiGet<ReleaseChangelogPayload>('/api/release-info/changelog');
      return data;
    },
    staleTime: 60_000,
  });
}