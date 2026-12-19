import { useQuery } from '@tanstack/react-query';
import type { ComponentUsageCatalogResponse } from '../contracts/component-usage/catalog';
import type { ComponentUsageHitKind } from '../contracts/component-usage/hit';
import { apiGet } from '../client';

const COMPONENT_USAGE_CATALOG_QUERY_KEY = 'component-usage-catalog';

export const useComponentUsageCatalogQuery = (
  kind: ComponentUsageHitKind = 'designer',
  options?: { enabled?: boolean },
) => useQuery({
  queryKey: [COMPONENT_USAGE_CATALOG_QUERY_KEY, kind],
  queryFn: async () => {
    const search = new URLSearchParams({ kind });
    const response = await apiGet<ComponentUsageCatalogResponse>(
      `/api/component-usage?${search.toString()}`,
    );
    return response.entries;
  },
  staleTime: 60_000,
  enabled: options?.enabled ?? true,
});