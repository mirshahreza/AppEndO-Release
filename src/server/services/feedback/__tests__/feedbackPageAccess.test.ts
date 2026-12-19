import { describe, expect, it } from 'vitest';
import type { AuthRequestContext } from '../../../middleware/auth.middleware';
import type {
  PlatformPageModule,
  PlatformRouteBinding,
} from '../../../../shared/api/contracts/platform/types';
import { canAuthOpenPage } from '../feedbackPageAccess';

const user = (roles: string[], userId = 5) =>
  ({ userId, role: roles[0] ?? 'USER', roles }) as unknown as AuthRequestContext;

const binding = (overrides: Partial<PlatformRouteBinding> = {}): PlatformRouteBinding => ({
  id: 1,
  mountId: 'studio',
  routePattern: 'users',
  pageKey: 'users',
  enabled: true,
  auth: null,
  ...overrides,
});

const pageModule = (overrides: Partial<PlatformPageModule> = {}): PlatformPageModule => ({
  pageKey: 'users',
  title: 'Users',
  loaderKind: 'core',
  loaderRef: 'core:Users',
  defaultRoles: null,
  enabled: true,
  ...overrides,
} as PlatformPageModule);

describe('feedback page access (#439)', () => {
  it('opens a page whose binding has no auth to any signed-in user', () => {
    expect(canAuthOpenPage({
      pageKey: 'users', auth: user(['USER']), bindings: [binding()], pageModule: pageModule(),
    })).toBe(true);
  });

  it('applies the page module default roles when the binding has no auth', () => {
    const input = { pageKey: 'users', bindings: [binding()], pageModule: pageModule({ defaultRoles: ['EDITOR'] }) };
    expect(canAuthOpenPage({ ...input, auth: user(['USER']) })).toBe(false);
    expect(canAuthOpenPage({ ...input, auth: user(['EDITOR']) })).toBe(true);
  });

  it('prefers the binding auth over default roles', () => {
    const input = {
      pageKey: 'users',
      bindings: [binding({ auth: { accessMode: 'specific', allowRoles: ['AUDITOR'] } as PlatformRouteBinding['auth'] })],
      pageModule: pageModule({ defaultRoles: ['EDITOR'] }),
    };
    expect(canAuthOpenPage({ ...input, auth: user(['EDITOR']) })).toBe(false);
    expect(canAuthOpenPage({ ...input, auth: user(['AUDITOR']) })).toBe(true);
  });

  it('denies a page with no enabled binding or a disabled module, except to admins', () => {
    expect(canAuthOpenPage({
      pageKey: 'users', auth: user(['USER']), bindings: [binding({ enabled: false })], pageModule: pageModule(),
    })).toBe(false);
    expect(canAuthOpenPage({
      pageKey: 'users', auth: user(['USER']), bindings: [binding({ pageKey: 'roles' })], pageModule: null,
    })).toBe(false);
    expect(canAuthOpenPage({
      pageKey: 'users', auth: user(['USER']), bindings: [binding()], pageModule: pageModule({ enabled: false }),
    })).toBe(false);
    expect(canAuthOpenPage({
      pageKey: 'users', auth: user(['ADMIN']), bindings: [], pageModule: null,
    })).toBe(true);
  });
});
