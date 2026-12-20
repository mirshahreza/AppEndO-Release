import { useQuery } from '@tanstack/react-query';
import { apiGet } from '../client';
import type { ThemePresetDocument } from '../contracts/appearance-presets/types';

const appearancePresetQueryKeys = {
  all: ['appearance', 'presets'] as const,
  detail: (swatchId: string) => [...appearancePresetQueryKeys.all, 'detail', swatchId] as const,
};

type ThemePresetDetailResponse = { success: boolean; preset: ThemePresetDocument };

async function fetchThemePreset(swatchId: string, signal?: AbortSignal): Promise<ThemePresetDocument> {
  const { data, response } = await apiGet<ThemePresetDetailResponse>(
    `/api/appearance/presets/${encodeURIComponent(swatchId)}`,
    { signal },
  );
  if (!response.ok || data?.success !== true || !data.preset) {
    throw new Error('Failed to load theme preset.');
  }
  return data.preset;
}

export function useThemePresetQuery(
  swatchId: string | null,
  options?: { enabled?: boolean },
) {
  return useQuery({
    queryKey: appearancePresetQueryKeys.detail(swatchId ?? ''),
    queryFn: ({ signal }) => fetchThemePreset(swatchId!, signal),
    enabled: (options?.enabled ?? true) && Boolean(swatchId),
  });
}
