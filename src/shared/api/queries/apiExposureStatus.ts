import { useQuery } from '@tanstack/react-query';
import { apiGet } from '../client';

export type ApiExposureStatus = {
  verdict: 'proxy-ok' | 'proxy-no-ip' | 'direct';
  request: {
    peerAddress: string | null;
    viaTrustedProxy: boolean;
    forwardedForPresent: boolean;
    realIpPresent: boolean;
    clientIp: string | null;
    clientIpTrusted: boolean;
  };
  settings: {
    mode: 'enforce' | 'report' | 'off';
    unknownIpLimitMultiplier: number;
    groups: Array<{ group: string; limit: number; windowSeconds: number; mode: 'enforce' | 'report' | 'off' }>;
    ruleOverrideCount: number;
    trustedProxies: string[];
    trustedIpCount: number;
    apiKeyCount: number;
  };
};

/** Settings → Production guide: what the API guard sees for this browser's request. */
export function useApiExposureStatusQuery() {
  return useQuery({
    queryKey: ['settings', 'api-exposure', 'status'] as const,
    queryFn: async () => {
      const { data, response } = await apiGet<ApiExposureStatus & { success?: boolean; error?: string }>(
        '/api/settings/api-exposure/status',
      );
      if (!response.ok || data.success === false) {
        throw new Error(data.error || 'Failed to load API exposure status.');
      }
      return data;
    },
    staleTime: 0,
  });
}
