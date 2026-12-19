import { useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { isDashboardHomePathname } from '../../../shared/lib/dashboardHomePath';
import { isAdminUser } from '../../../app/guards/roleAccess';
import { useAuth } from '../../../contexts/AuthContext';
import { useDashboardLayout } from '../../../contexts/DashboardLayoutContext';
import {
  dashboardQueryKeys,
  fetchDashboardSummary,
} from '../../../shared/api/queries/dashboard';
import {
  isDashboardLayoutBlockId,
  type DashboardWidgetId,
} from '../../../shared/lib/userDashboardLayout';
import type { useDashboardPage } from './useDashboardPage';
import { useFeedbackDashboardWidget } from './useFeedbackDashboardWidget';
import { useMyInboxWidget } from './useMyInboxWidget';

type DashboardPageModel = ReturnType<typeof useDashboardPage>;

/**
 * Maps widget ids to `true` when content is loaded and empty. Missing/false entries mean the widget stays visible.
 */
export function useDashboardWidgetVacancyMap(page: DashboardPageModel): Partial<Record<DashboardWidgetId, boolean>> {
  const { pathname } = useLocation();
  const onDashboard = isDashboardHomePathname(pathname);
  const { homeShortcuts, homeWidgetRegistry } = useDashboardLayout();
  const { currentUser } = useAuth();
  const isAdmin = isAdminUser(currentUser);
  const workItems = useMyInboxWidget(onDashboard);
  const feedback = useFeedbackDashboardWidget();
  const summaryQuery = useQuery({
    queryKey: dashboardQueryKeys.summary(),
    queryFn: ({ signal }) => fetchDashboardSummary(signal),
    enabled: onDashboard && isAdmin,
  });

  return useMemo(() => {
    const empty: Partial<Record<DashboardWidgetId, boolean>> = {};

    if (!workItems.isLoading && !workItems.isError) {
      const total = workItems.assignedCount + workItems.claimableCount + workItems.claimedCount;
      if (total === 0) {
        empty['my-inbox'] = true;
      }
    }

    if (!feedback.enabled) {
      empty.feedback = true;
    } else if (!feedback.isLoading && !feedback.isError && feedback.rows.length === 0) {
      empty.feedback = true;
    }

    if (homeShortcuts.length === 0) {
      empty['my-shortcuts'] = true;
    }

    if (page.myLinks.length === 0) {
      empty['my-links'] = true;
    }

    if (page.quickActions.length === 0) {
      empty['quick-actions'] = true;
    }

    if (page.insightLinks.length === 0) {
      empty.insights = true;
    }

    if (!page.isLoadingAdminData) {
      if (page.kpiCards.length === 0) {
        empty.kpi = true;
      }
      if (page.healthRows.length === 0) {
        empty.health = true;
      }
    }


    if (!summaryQuery.isLoading && !summaryQuery.isError) {
      const summary = summaryQuery.data;
      const jobsEmpty = !summary?.activity.jobs[0];
      const logsEmpty = (summary?.activity.logs ?? []).filter((log) => log.level === 'ERROR').length === 0;

      for (const entry of homeWidgetRegistry) {
        if (isDashboardLayoutBlockId(entry.layoutId)) {
          continue;
        }
        switch (entry.componentRef) {
          case 'core:JobsHomeWidget':
            if (jobsEmpty) {
              empty[entry.layoutId] = true;
            }
            break;
          case 'core:LogsHomeWidget':
            if (logsEmpty) {
              empty[entry.layoutId] = true;
            }
            break;
          default:
            break;
        }
      }
    }

    return empty;
  }, [
    feedback.enabled,
    feedback.isError,
    feedback.isLoading,
    feedback.rows.length,
    homeShortcuts.length,
    homeWidgetRegistry,
    page.healthRows.length,
    page.insightLinks.length,
    page.isLoadingAdminData,
    page.kpiCards.length,
    page.myLinks.length,
    page.quickActions.length,
    summaryQuery.data,
    summaryQuery.isError,
    summaryQuery.isLoading,
    workItems.assignedCount,
    workItems.claimableCount,
    workItems.claimedCount,
    workItems.isError,
    workItems.isLoading,
  ]);
}
