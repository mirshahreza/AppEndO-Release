import { describe, expect, it } from 'vitest';
import { dashboardCanvasOwnsActiveRoute } from '../dashboardCanvasQueryLocation';

const insightsDocument = {
  id: 'studio-insights-people',
  name: 'studio-insights-people',
};

describe('dashboardCanvasOwnsActiveRoute', () => {
  it('does not treat a shell-mounted insights canvas as the active route', () => {
    expect(dashboardCanvasOwnsActiveRoute({
      pathname: '/iq/private-vertical/members-all',
      activePageKey: null,
      document: insightsDocument,
    })).toBe(false);
  });

  it('does not write dashboard query state onto a different page', () => {
    expect(dashboardCanvasOwnsActiveRoute({
      pathname: '/iq/private-vertical/members-all',
      activePageKey: 'studio-insights-people',
      document: insightsDocument,
    })).toBe(false);
  });

  it('owns the router location when the insights page is the active route', () => {
    expect(dashboardCanvasOwnsActiveRoute({
      pathname: '/iq/studio/insights/people',
      activePageKey: 'studio-insights-people',
      document: insightsDocument,
    })).toBe(true);
  });

  it('matches a custom dashboard only on its published route', () => {
    const config = {
      pageModules: [{
        pageKey: 'sales-dashboard',
        loaderRef: 'general/sales-dashboard@v2',
        enabled: true,
      }],
      bindings: [{
        pageKey: 'sales-dashboard',
        routePattern: 'reports/sales',
        enabled: true,
      }],
    };
    const document = { id: 'sales-dashboard', name: 'sales-dashboard' };

    expect(dashboardCanvasOwnsActiveRoute({
      pathname: '/us/studio/reports/sales',
      activePageKey: 'sales-dashboard',
      document,
      config,
    })).toBe(true);
    expect(dashboardCanvasOwnsActiveRoute({
      pathname: '/us/studio/users',
      activePageKey: 'sales-dashboard',
      document,
      config,
    })).toBe(false);
  });
});
