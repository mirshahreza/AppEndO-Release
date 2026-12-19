import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

import { useAuth } from '../../contexts/AuthContext';
import { queryClient } from '../api/queryClient';
import { dashboardQueryKeys, fetchDashboardSummary } from '../api/queries/dashboard';

const DASHBOARD_SUMMARY_WARM_STALE_MS = 45_000;

/**
 * Warms dashboard summary after shell paint so the home route avoids a cold fetch on first visit.
 */
const isStudioDashboardPath = (pathname: string): boolean => {
  const normalized = pathname.replace(/\/+$/, '');
  return /\/studio$/.test(normalized)
    || normalized.endsWith('/studio/dashboard')
    || normalized.endsWith('/studio/home');
};

export const StudioShellWarmPrefetch: React.FC = () => {
  const { pathname } = useLocation();
  const { currentUser } = useAuth();
  const canWarmDashboard = Boolean(
    currentUser?.roles?.includes('ADMIN') || currentUser?.role?.toUpperCase() === 'ADMIN',
  );

  useEffect(() => {
    if (!canWarmDashboard || !isStudioDashboardPath(pathname)) {
      return;
    }
    const schedule =
      typeof window.requestIdleCallback === 'function'
        ? (cb: () => void) => window.requestIdleCallback(cb, { timeout: 6000 })
        : (cb: () => void) => window.setTimeout(cb, 1200);
    const handle = schedule(() => {
      void queryClient.prefetchQuery({
        queryKey: dashboardQueryKeys.summary(),
        queryFn: ({ signal }) => fetchDashboardSummary(signal),
        staleTime: DASHBOARD_SUMMARY_WARM_STALE_MS,
      });
    });
    return () => {
      if (typeof window.cancelIdleCallback === 'function' && typeof handle === 'number') {
        window.cancelIdleCallback(handle);
      } else {
        window.clearTimeout(handle);
      }
    };
  }, [canWarmDashboard, pathname]);

  return null;
};