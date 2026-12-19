import { beforeEach, describe, expect, it, vi } from 'vitest';

const service = vi.hoisted(() => ({
  assertDashboardPageAccess: vi.fn(async () => ({ permission: 'view', publicVisitor: false })),
  executeDashboardDomainPivot: vi.fn(async () => ({ success: true, data: { cells: [] } })),
  loadDashboardPage: vi.fn(() => ({ config: { domain: [] } })),
}));

vi.mock('../../../../../server/services/dashboard-canvas/dashboardCanvas.service', () => service);
vi.mock('../../../../../shared/lib/dashboardCanvas', () => ({ assertPivotSpecInDomain: vi.fn() }));
vi.mock('../../../../../server/config/settingsFile', () => ({ SETTINGS_PATH: 'settings.json' }));

import { queryDashboardDomainTool } from '../queryDashboardDomain';

const args = {
  pageId: 'page-1',
  domainEntryId: 'sales',
  spec: { rows: [{ field: 'region' }], measures: [{ field: 'amount', aggregation: 'sum' }] },
};

const context = (docAccessPrincipal?: { isAdmin: boolean; roles: string[]; userId?: number; email?: string }) => ({
  mode: 'agent' as const,
  allowedGroups: ['data' as const],
  ...(docAccessPrincipal ? { docAccessPrincipal } : {}),
});

/** #31 decision 14 — the assistant's dashboard pivot runs as the chat user, like the page's own route. */
describe('query_dashboard_domain runs as the chat user', () => {
  beforeEach(() => vi.clearAllMocks());

  it('checks page access and passes the user as the actor (row scope)', async () => {
    const result = await queryDashboardDomainTool.execute(args, context({ isAdmin: false, roles: ['STAFF'], userId: 7, email: 'a@example.com' }));
    expect(result.ok).toBe(true);
    expect(service.assertDashboardPageAccess).toHaveBeenCalledWith(expect.objectContaining({ pageId: 'page-1', userId: 7, roles: ['STAFF'], isAdmin: false }));
    expect(service.executeDashboardDomainPivot).toHaveBeenCalledWith(expect.objectContaining({ actorUserId: 7, policyContextKey: 'mcp:query_dashboard_domain:7' }));
  });

  it('refuses when the user may not open the page', async () => {
    service.assertDashboardPageAccess.mockRejectedValueOnce(new Error('Forbidden.'));
    const result = await queryDashboardDomainTool.execute(args, context({ isAdmin: false, roles: ['STAFF'], userId: 7 }));
    expect(result).toEqual(expect.objectContaining({ ok: false, summary: 'Forbidden.' }));
    expect(service.executeDashboardDomainPivot).not.toHaveBeenCalled();
  });

  it('refuses a run with no user', async () => {
    const result = await queryDashboardDomainTool.execute(args, context());
    expect(result).toEqual(expect.objectContaining({ ok: false, error: 'no_identity' }));
    expect(service.executeDashboardDomainPivot).not.toHaveBeenCalled();
  });
});
