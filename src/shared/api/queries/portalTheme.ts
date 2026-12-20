import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiDelete, apiGet, apiPut, resolveApiMutationErrorMessage } from '../client';
import type { PortalTheme, SavePortalThemeInput } from '../contracts/appearance/portalTheme.schema';
import type { PortalThemeContrastResult } from '../../theme/portalTheme';
import type { ThemeTokenMap } from '../../theme/themePresetUtils';

/** GET/PUT/DELETE /api/appearance/portal-theme/:portal (#116 step 5c-2). */
export type PortalThemeView = {
  success: true;
  /** Portal segment, as on the Portals page. */
  portal: string;
  theme: PortalTheme | null;
  resolvedTokens: ThemeTokenMap | null;
  contrast: PortalThemeContrastResult[];
  studioDefaultAccentHex: string | null;
};

export const portalThemeQueryKeys = {
  all: ['appearance', 'portal-theme'] as const,
  detail: (portal: string) => [...portalThemeQueryKeys.all, portal] as const,
};

const portalThemePath = (portal: string) => `/api/appearance/portal-theme/${encodeURIComponent(portal)}`;

/** Error with the failing contrast pairs when the server refuses a theme. */
export class PortalThemeSaveError extends Error {
  constructor(message: string, readonly contrast: PortalThemeContrastResult[] = []) {
    super(message);
  }
}

async function fetchPortalTheme(portal: string, signal?: AbortSignal): Promise<PortalThemeView> {
  const { data, response } = await apiGet<PortalThemeView>(portalThemePath(portal), { signal });
  if (!response.ok || data?.success !== true) {
    throw new Error('Failed to load portal theme.');
  }
  return data;
}

export function usePortalThemeQuery(portal: string | null, options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: portalThemeQueryKeys.detail(portal ?? ''),
    queryFn: ({ signal }) => fetchPortalTheme(portal!, signal),
    enabled: (options?.enabled ?? true) && Boolean(portal?.trim()),
    staleTime: 300_000,
    refetchOnWindowFocus: false,
  });
}

export function useSavePortalThemeMutation(portal: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: SavePortalThemeInput): Promise<PortalThemeView> => {
      const { data, response } = await apiPut<PortalThemeView & { error?: string; contrast?: PortalThemeContrastResult[] }>(
        portalThemePath(portal),
        input,
      );
      if (!response.ok || data?.success !== true) {
        throw new PortalThemeSaveError(
          resolveApiMutationErrorMessage(data, 'Failed to save portal theme.'),
          data?.contrast ?? [],
        );
      }
      return data;
    },
    onSuccess: (view) => {
      queryClient.setQueryData(portalThemeQueryKeys.detail(portal), view);
    },
  });
}

export function useResetPortalThemeMutation(portal: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<PortalThemeView> => {
      const { data, response } = await apiDelete<PortalThemeView>(portalThemePath(portal));
      if (!response.ok || data?.success !== true) {
        throw new Error(resolveApiMutationErrorMessage(data, 'Failed to reset portal theme.'));
      }
      return data;
    },
    onSuccess: (view) => {
      queryClient.setQueryData(portalThemeQueryKeys.detail(portal), view);
    },
  });
}

export function useSaveStudioDefaultAccentMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (accentHex: string): Promise<string> => {
      const { data, response } = await apiPut<{ success: boolean; studioDefaultAccentHex: string }>(
        '/api/appearance/studio-default-accent',
        { accentHex },
      );
      if (!response.ok || data?.success !== true) {
        throw new Error(resolveApiMutationErrorMessage(data, 'Failed to save the Studio default accent.'));
      }
      return data.studioDefaultAccentHex;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: portalThemeQueryKeys.all });
    },
  });
}
