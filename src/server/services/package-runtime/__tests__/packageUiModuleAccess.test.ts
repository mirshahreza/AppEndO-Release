import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExtensionUiRoutesPreviewRoute } from '../../../../shared/api/contracts/package-manifest/extensionUiRoutes';
import type { AuthRequestContext } from '../../../middleware/auth.middleware';

const store = vi.hoisted(() => ({ applied: [] as unknown[] }));
vi.mock('../../../../core/platform-registry/PlatformRegistryFileStore', () => ({
  listPageModuleFiles: () => [],
  listRouteBindingFiles: () => [],
}));
vi.mock('../../../../core/packages/PackageFileStore', () => ({
  listDeploymentAppliedRecords: () => store.applied,
}));

import { listAccessiblePageKeys } from '../../feedback/feedbackPageAccess';
import { userCanLoadPackageUiModule } from '../packageUiModuleAccess';

const user = (...roles: string[]) => ({ userId: 5, role: roles[0], roles }) as unknown as AuthRequestContext;
const route = (pageKey: string, surface: 'personal' | 'studio', more: Partial<ExtensionUiRoutesPreviewRoute> = {}) => ({
  ...more, pageKey, surface, title: pageKey, mountId: 'studio', routePattern: pageKey, loaderRef: `notes:${pageKey}`,
});

/** #290 — a package from the marketplace keeps its pages only in its deployment record. */
describe('who may load the code of an installed package page', () => {
  beforeEach(() => {
    store.applied = [{
      kind: 'extension-ui-routes',
      packageId: 'notes',
      version: '1.0.0',
      appliedAt: '2026-01-01T00:00:00.000Z',
      routes: [route('my-notes', 'personal'), route('notes-admin', 'studio')],
    }];
  });

  it('gives a personal page to every signed-in user, and an admin page to admins only', () => {
    expect(userCanLoadPackageUiModule('notes', 'my-notes', user('EMPLOYEE'))).toBe(true);
    expect(userCanLoadPackageUiModule('notes', 'notes-admin', user('EMPLOYEE'))).toBe(false);
    expect(userCanLoadPackageUiModule('notes', 'notes-admin', user('ADMIN'))).toBe(true);
    expect(listAccessiblePageKeys(user('EMPLOYEE'))).toEqual(['my-notes']);
  });

  it('gives an admin page also to the roles its package names, and to nobody else (#336)', () => {
    store.applied = [{ ...(store.applied[0] as object), routes: [route('notes-admin', 'studio', { allowRoles: ['NOTES_EDITOR'] })] }];
    for (const [role, may] of [['NOTES_EDITOR', true], ['ADMIN', true], ['EMPLOYEE', false]] as const) {
      expect(userCanLoadPackageUiModule('notes', 'notes-admin', user(role))).toBe(may);
      expect(listAccessiblePageKeys(user(role)).includes('notes-admin')).toBe(may);
    }
    expect(userCanLoadPackageUiModule('notes', 'notes-admin', undefined)).toBe(false);
  });

  it('gives nothing without a session, for another package, or after the package is gone', () => {
    expect(userCanLoadPackageUiModule('notes', 'my-notes', undefined)).toBe(false);
    expect(userCanLoadPackageUiModule('other', 'my-notes', user('EMPLOYEE'))).toBe(false);
    store.applied = [];
    expect(userCanLoadPackageUiModule('notes', 'my-notes', user('EMPLOYEE'))).toBe(false);
  });
});
