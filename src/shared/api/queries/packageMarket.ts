import { skipToken, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { assertMutationAccepted, refusedError } from '../mutationErrorMessage';
import type {
  MarketInstallRequest,
  MarketPreparedStep,
  PackageMarketReport,
} from '../contracts/package-market/types';
import type { ApiFetchInit } from '../authSession';
import { apiGet, apiRequest, type ApiMutationResponse } from '../client';
import { invalidatePackageRuntimeQueries } from './packages';

const packageMarketQueryKey = ['packages', 'market'] as const;

/** A download or an install may take minutes, so the usual 30 second limit is off. */
const postLong = <T>(path: string, body: unknown) => {
  const init: ApiFetchInit = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    timeoutMs: null,
  };
  return apiRequest<T>(path, init);
};

export const marketImageUrl = (sha256: string): string => `/api/packages/market/images/${sha256}`;

/** Reads the saved catalog; `follow` keeps the step of a running install up to date. */
export const usePackageMarketQuery = (options?: { follow?: boolean }) => useQuery({
  queryKey: packageMarketQueryKey,
  queryFn: async (): Promise<PackageMarketReport> => {
    const { data, response } = await apiGet<ApiMutationResponse & { market?: PackageMarketReport }>('/api/packages/market');
    assertMutationAccepted(data, response, 'Failed to read the package market.');
    if (!data.market) throw new Error('Failed to read the package market.');
    return data.market;
  },
  refetchInterval: options?.follow ? 2_000 : false,
  retry: false,
});

export const useRefreshPackageMarket = () => {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: packageMarketQueryKey });
};

/**
 * What the last operation ended with. An install reloads the platform's routes, which mounts the page
 * again; kept here, the message is still there afterwards.
 */
export function useMarketOutcome<T>(): [T | null, (next: T | null) => void] {
  const queryClient = useQueryClient();
  const key = ['packages', 'market-outcome'] as const;
  const { data } = useQuery<T | null>({ queryKey: key, queryFn: skipToken });
  return [data ?? null, (next) => { queryClient.setQueryData<T | null>(key, next); }];
}

/** Downloads and checks the files; nothing is installed. */
export const usePrepareMarketInstallMutation = () => useMutation({
  mutationFn: async (packageId: string): Promise<MarketPreparedStep[]> => {
    const { data, response } = await postLong<ApiMutationResponse & { steps?: MarketPreparedStep[] }>(
      `/api/packages/market/${encodeURIComponent(packageId)}/prepare`, {},
    );
    assertMutationAccepted(data, response, 'Failed to download the package.');
    return data.steps ?? [];
  },
});

export type MarketInstallError = Error & {
  details?: string[];
  restoredVersion?: string | null;
  failedPackageId?: string;
  completed?: string[];
};

type InstallResponse = ApiMutationResponse & Pick<MarketInstallError, 'details' | 'restoredVersion' | 'failedPackageId' | 'completed'>
  & { changedDbScripts?: string[] };

export const useInstallFromMarketMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ packageId, request }: { packageId: string; request: MarketInstallRequest }): Promise<{ changedDbScripts: string[] }> => {
      const { data, response } = await postLong<InstallResponse>(`/api/packages/market/${encodeURIComponent(packageId)}/install`, request);
      if (!response.ok || !data.success) {
        const { details, restoredVersion, failedPackageId, completed } = data;
        throw Object.assign(refusedError(data, 'Install failed.'), { details, restoredVersion, failedPackageId, completed });
      }
      return { changedDbScripts: data.changedDbScripts ?? [] };
    },
    onSettled: async () => {
      void queryClient.invalidateQueries({ queryKey: ['packages', 'updates'] });
      await invalidatePackageRuntimeQueries(queryClient);
      await queryClient.invalidateQueries({ queryKey: packageMarketQueryKey });
    },
  });
};
