import { describe, expect, it, vi } from 'vitest';
import type { PlatformRuntimeConfig } from '../../../../shared/api/contracts/platform/types';

/** #327 A6 — a published page is read by whoever may open a route that shows it. */
vi.mock('../../../domain/component-designer/publishIo', () => ({
  readDesignerPublishIndex: () => ({
    components: {
      'general/payroll': { componentPath: 'general/payroll', draftId: 'draft-payroll', publishedVersion: 2 },
      'general/lost': { componentPath: 'general/lost', draftId: 'draft-lost', publishedVersion: 1 },
      'general/orphan': { componentPath: 'general/orphan', draftId: 'draft-orphan', publishedVersion: 1 },
    },
  }),
}));
vi.mock('../platformRuntimeConfig.service', () => ({ getPlatformRuntimeConfig: vi.fn() }));
const { canOpenDesignerPage } = await import('../designerPageAccess.service');

const auth = (roles: string[]) => ({ userId: 7, email: 'u@example.test', role: roles[0], roles });
const config = (binding: object, page: object = {}) => ({
  bindings: [{ id: 1, routePattern: 'payroll', pageKey: 'payroll', enabled: true, auth: null, ...binding }],
  pageModules: [{ pageKey: 'payroll', loaderKind: 'designer', loaderRef: 'general/payroll@v2', enabled: true, ...page }],
  shells: [{ shellKey: 'studio', enabled: true, notFoundPageRef: 'general/lost' }],
}) as unknown as Pick<PlatformRuntimeConfig, 'bindings' | 'pageModules' | 'shells'>;
const hr = { accessMode: 'specific', allowRoles: ['HR'], allowUsers: [], denyRoles: [], denyUsers: [] };

describe('canOpenDesignerPage', () => {
  it('follows the access list of the route', () => {
    expect(canOpenDesignerPage(config({ auth: hr }), 'draft-payroll', auth(['STAFF']))).toBe(false);
    expect(canOpenDesignerPage(config({ auth: hr }), 'draft-payroll', auth(['STAFF', 'HR']))).toBe(true);
    expect(canOpenDesignerPage(config({ auth: null }), 'draft-payroll', auth(['STAFF']))).toBe(true);
    expect(canOpenDesignerPage(config({ auth: null }, { defaultRoles: ['HR'] }), 'draft-payroll', auth(['STAFF']))).toBe(false);
  });

  it('knows a route that names the component itself', () => {
    const alone = config({ routePattern: 'component-alone/general/payroll', pageKey: 'other', auth: hr });
    expect(canOpenDesignerPage(alone, 'draft-payroll', auth(['HR']))).toBe(true);
    expect(canOpenDesignerPage(alone, 'draft-payroll', auth(['STAFF']))).toBe(false);
  });

  it('keeps a page without an enabled route for the builders', () => {
    for (const settings of [config({ enabled: false }), config({}, { enabled: false })]) {
      expect(canOpenDesignerPage(settings, 'draft-payroll', auth(['STAFF']))).toBe(false);
    }
    expect(canOpenDesignerPage(config({}), 'draft-orphan', auth(['STAFF']))).toBe(false);
    expect(canOpenDesignerPage(config({}), 'draft-orphan', auth(['DEVELOPER']))).toBe(true);
  });

  it('shows the "not found" page of a portal to every signed-in user', () => {
    expect(canOpenDesignerPage(config({}), 'draft-lost', auth(['STAFF']))).toBe(true);
  });
});
