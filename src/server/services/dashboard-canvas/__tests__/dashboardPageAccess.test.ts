import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FunctionAccessControl } from '../../../../shared/api/contracts/server-functions/accessControl';

/** #327 Q5 — who may open a dashboard, share it, and read the data of its widgets. */

type Row = { pageId: string; accessControl: string | null; accessPermission: string; ownerUserId: number; embedAllowedOrigins: null };
let row: Row | null = null;
let definitionAccess: FunctionAccessControl;
const openByRoute = vi.fn(async () => false);
const execute = vi.fn(async () => ({ success: true }));

const page = (id: string, createdBy = 'author@example.test') => ({
  id,
  folder: 'general',
  metadata: { createdBy },
  document: {
    id,
    rootNodeId: 'root',
    nodes: { root: { id: 'root', props: {} } },
  },
});
vi.mock('../../../domain/component-designer/drafts', () => ({
  // Finds a page by other spellings too, like the real lookup.
  getDesignerDraft: (lookup: string) => {
    const id = lookup.toLowerCase().split('/').at(-1);
    return id === 'sales' || id === 'studio-insights-people' ? page(id) : null;
  },
  getDesignerDraftVersion: () => null,
}));
vi.mock('../../../domain/component-designer/publishIo', () => ({ listDesignerPublishEntriesForDraft: () => [] }));
vi.mock('../../../domain/component-designer/builderFolderPermissions', () => ({
  canAccessBuilderFolder: (_folder: unknown, roles: string[]) => roles.includes('BUILDER'),
}));
vi.mock('../../../domain/users/userRoleRepository', () => ({
  getUserRolesForRequest: async (userId: number) => (userId === 1 ? ['ADMIN'] : ['STAFF']),
}));
vi.mock('../../platform/designerPageAccess.service', () => ({ userCanOpenDesignerPage: openByRoute }));
vi.mock('../../../domain/dashboard-canvas/dashboardCanvasSequelizeModels', () => ({
  getDashboardPageAccessModel: () => ({ findByPk: async (id: string) => (row?.pageId === id ? row : null) }),
  getDashboardSnapshotModel: vi.fn(),
  getDashboardWidgetCommentModel: vi.fn(),
}));
vi.mock('../../../../shared/lib/dashboardCanvas', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../shared/lib/dashboardCanvas')>()),
  assertPivotSpecInDomain: () => undefined,
}));
vi.mock('../../../../shared/api/contracts/dashboard-canvas', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../shared/api/contracts/dashboard-canvas')>()),
  parseDashboardCanvasPageConfig: () => ({ domain: [{ id: 'orders', dataSourceRef: { id: 'ds', edgeModelId: 'em' } }] }),
}));
vi.mock('../../../db/dataSourcesStore', () => ({ getDataSourcesFromSettings: () => [{ id: 'ds' }] }));
vi.mock('../../data-api/edgeModelStore', () => ({ listEdgeModels: () => [{ id: 'em', dataSourceId: 'ds' }] }));
vi.mock('../../data-api/edgeApiStore', () => ({
  listEdgeApiDefinitions: () => [{ id: 'def', edgeModelId: 'em', accessControl: definitionAccess, operations: [{ id: 'p', kind: 'pivot' }] }],
}));
vi.mock('../../data-api/dataApiExecutor', () => ({ DataApiExecutor: class { execute = execute; } }));
vi.mock('../../data-api/pivotExecute', () => ({ executePivot: vi.fn() }));

const { assertDashboardPageAccess, assertMayManageDashboardSharing, executeDashboardDomainPivot } = await import('../dashboardCanvas.service');

const acl = (patch: Partial<FunctionAccessControl>): FunctionAccessControl => ({
  accessMode: 'specific', allowRoles: [], allowUsers: [], denyRoles: [], denyUsers: [], ...patch,
});
const staff = { userId: 7, email: 'staff@example.test', roles: ['STAFF'], isAdmin: false };
const developer = { userId: 5, email: 'dev@example.test', roles: ['DEVELOPER'], isAdmin: false };
const author = { userId: 6, email: 'Author@example.test', roles: ['STAFF'], isAdmin: false };
const admin = { userId: 1, email: 'admin@example.test', roles: ['STAFF', 'ADMIN'], isAdmin: true };
const status = (statusCode: number) => ({ statusCode });

beforeEach(() => {
  row = null;
  definitionAccess = acl({ allowRoles: ['SALES'] });
  openByRoute.mockReset().mockResolvedValue(false);
  execute.mockClear();
});

describe('assertDashboardPageAccess', () => {
  const shared = (accessControl: string, accessPermission = 'view') => {
    row = { pageId: 'sales', accessControl, accessPermission, ownerUserId: 6, embedAllowedOrigins: null };
  };

  it('follows the route of the page while there is no access row', async () => {
    await expect(assertDashboardPageAccess({ pageId: 'sales', ...staff })).rejects.toMatchObject(status(403));
    openByRoute.mockResolvedValue(true);
    await expect(assertDashboardPageAccess({ pageId: 'sales', ...staff, wantPersonalize: true }))
      .resolves.toEqual({ permission: 'personalize', publicVisitor: false });
    await expect(assertDashboardPageAccess({ pageId: 'sales', userId: null })).rejects.toMatchObject(status(401));
  });

  it('lets those who build the page see it before it has a route', async () => {
    for (const principal of [admin, developer, author, { ...staff, roles: ['BUILDER'] }]) {
      // eslint-disable-next-line no-await-in-loop
      await expect(assertDashboardPageAccess({ pageId: 'sales', ...principal })).resolves.toMatchObject({ permission: 'personalize' });
    }
  });

  it('opens an Insights page to ADMIN only, whatever the route or an access row says', async () => {
    openByRoute.mockResolvedValue(true);
    row = { pageId: 'studio-insights-people', accessControl: JSON.stringify(acl({ accessMode: 'public' })), accessPermission: 'view', ownerUserId: 7, embedAllowedOrigins: null };
    await expect(assertDashboardPageAccess({ pageId: 'studio-insights-people', ...staff })).rejects.toMatchObject(status(403));
    await expect(assertDashboardPageAccess({ pageId: 'studio-insights-people', ...developer })).rejects.toMatchObject(status(403));
    await expect(assertDashboardPageAccess({ pageId: 'studio-insights-people', ...admin })).resolves.toBeDefined();
  });

  it('refuses another spelling of a page id', async () => {
    openByRoute.mockResolvedValue(true);
    for (const pageId of ['Studio-Insights-People', 'general/studio-insights-people', 'general/sales', 'nope']) {
      // eslint-disable-next-line no-await-in-loop
      await expect(assertDashboardPageAccess({ pageId, ...staff }), pageId).rejects.toMatchObject(status(404));
    }
  });

  it('follows the access row when there is one', async () => {
    openByRoute.mockResolvedValue(true);
    shared(JSON.stringify(acl({ allowRoles: ['SALES'] })));
    await expect(assertDashboardPageAccess({ pageId: 'sales', ...staff })).rejects.toMatchObject(status(403));
    await expect(assertDashboardPageAccess({ pageId: 'sales', ...staff, roles: ['STAFF', 'SALES'] })).resolves.toMatchObject({ permission: 'view' });
    await expect(assertDashboardPageAccess({ pageId: 'sales', ...staff, roles: ['SALES'], wantPersonalize: true })).rejects.toMatchObject(status(403));
    shared(JSON.stringify(acl({ accessMode: 'public' })));
    await expect(assertDashboardPageAccess({ pageId: 'sales', userId: null })).resolves.toEqual({ permission: 'view', publicVisitor: true });
  });

  it('stays closed when the stored access list is broken', async () => {
    openByRoute.mockResolvedValue(true);
    shared('{oops');
    await expect(assertDashboardPageAccess({ pageId: 'sales', ...staff })).rejects.toMatchObject(status(403));
  });
});

describe('assertMayManageDashboardSharing', () => {
  it('lets ADMIN or the author share a page first, and nobody else', async () => {
    openByRoute.mockResolvedValue(true);
    await expect(assertMayManageDashboardSharing('sales', admin)).resolves.toBe('sales');
    await expect(assertMayManageDashboardSharing('sales', author)).resolves.toBe('sales');
    await expect(assertMayManageDashboardSharing('sales', staff)).rejects.toMatchObject(status(403));
    await expect(assertMayManageDashboardSharing('studio-insights-people', author)).rejects.toMatchObject(status(403));
  });

  it('then leaves it to the owner', async () => {
    row = { pageId: 'sales', accessControl: null, accessPermission: 'view', ownerUserId: 7, embedAllowedOrigins: null };
    await expect(assertMayManageDashboardSharing('sales', staff)).resolves.toBe('sales');
    await expect(assertMayManageDashboardSharing('sales', author)).rejects.toMatchObject(status(403));
  });
});

describe('executeDashboardDomainPivot', () => {
  const run = (extra: Partial<Parameters<typeof executeDashboardDomainPivot>[0]>) => executeDashboardDomainPivot({
    pageId: 'sales', domainEntryId: 'orders', spec: {}, policyContextKey: 'k', settingsPath: 'x', ...extra,
  });

  it('asks the access list of the Data API behind the widget', async () => {
    await expect(run({ principal: staff, actorUserId: 7 })).rejects.toMatchObject(status(403));
    await expect(run({ principal: { userId: null } })).rejects.toMatchObject(status(403));
    expect(execute).not.toHaveBeenCalled();
    await expect(run({ principal: { ...staff, roles: ['STAFF', 'SALES'] }, actorUserId: 7 })).resolves.toEqual({ success: true });
    await expect(run({ principal: admin, actorUserId: 1 })).resolves.toEqual({ success: true });
  });

  it('uses the current roles of the acting user when the caller names no principal', async () => {
    await expect(run({ actorUserId: 7 })).rejects.toMatchObject(status(403));
    await expect(run({ actorUserId: null })).rejects.toMatchObject(status(403));
    await expect(run({ actorUserId: 1 })).resolves.toEqual({ success: true });
  });
});
