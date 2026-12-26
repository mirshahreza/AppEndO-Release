import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { INVENTORY_DOC, collectApiRoutes, renderInventory } from '../apiInventory';

describe('API inventory (#290)', () => {
  it('matches the code (regenerate: npx tsx scripts/ci/apiInventory.ts --write)', () => {
    const committed = fs.readFileSync(INVENTORY_DOC, 'utf8').replace(/\r\n/g, '\n');
    expect(committed).toBe(renderInventory());
  });

  it('finds routes from routers, direct app routes and register functions', () => {
    const byKey = new Map(collectApiRoutes().map((route) => [`${route.method} ${route.path}`, route]));
    expect(byKey.get('POST /api/auth/login')).toMatchObject({ exposure: 'public', group: 'auth-login' });
    expect(byKey.get('GET /api/auth/sessions')).toMatchObject({ exposure: 'internal', routeCheck: 'session' });
    expect(byKey.get('GET /api/release-info')).toMatchObject({ exposure: 'internal' });
    expect(byKey.get('GET /api/client-diagnostics')).toMatchObject({ exposure: 'internal' });
    expect(byKey.get('POST /api/vertical-product/public/member/login')).toBeUndefined();
    expect(byKey.get('POST /api/vertical-product/membership/:memberId/resend-registration-sms')).toBeUndefined();
  });

  it('labels every public route with a rate-limit group', () => {
    const publicRoutes = collectApiRoutes().filter((route) => route.exposure === 'public');
    expect(publicRoutes.length).toBeGreaterThan(45);
    expect(publicRoutes.every((route) => route.group.length > 0)).toBe(true);
  });
});
