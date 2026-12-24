import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { assertMutationAccepted } from '../mutationErrorMessage';
import type { PackageCatalogSettings, PackageUpdatesReport } from '../contracts/package-updates/types';
import { apiGet, apiPost, apiPut, type ApiMutationResponse } from '../client';

const packageUpdatesQueryKey = ['packages', 'updates'] as const;

type PackageUpdatesResponse = ApiMutationResponse & { updates?: PackageUpdatesReport };

const accept = (data: PackageUpdatesResponse, response: Response): PackageUpdatesReport => {
  assertMutationAccepted(data, response, 'Failed to read the available updates.');
  if (!data.updates) throw new Error('Failed to read the available updates.');
  return data.updates;
};

/** Reads what the server already knows; it never waits for the internet. */
export const usePackageUpdatesQuery = () => useQuery({
  queryKey: packageUpdatesQueryKey,
  queryFn: async () => {
    const { data, response } = await apiGet<PackageUpdatesResponse>('/api/packages/updates');
    return accept(data, response);
  },
  retry: false,
});

export const useCheckPackageUpdatesMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data, response } = await apiPost<PackageUpdatesResponse>('/api/packages/updates/check', {});
      return accept(data, response);
    },
    onSuccess: (updates) => queryClient.setQueryData(packageUpdatesQueryKey, updates),
  });
};

export const useSavePackageCatalogSettingsMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (settings: PackageCatalogSettings) => {
      const { data, response } = await apiPut<PackageUpdatesResponse>('/api/packages/updates/settings', settings);
      return accept(data, response);
    },
    onSuccess: (updates) => queryClient.setQueryData(packageUpdatesQueryKey, updates),
  });
};
