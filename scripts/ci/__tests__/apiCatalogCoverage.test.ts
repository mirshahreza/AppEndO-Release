import { beforeAll, describe, expect, it } from 'vitest';
import type { ApiCatalogCoverage } from '../apiCatalogCoverage';
import { collectApiRoutes } from '../apiInventory';
import { computeApiCatalogCoverage, readUndescribedBaseline } from '../apiCatalogCoverage';
import { NON_OPERATION_REASONS, NON_OPERATION_ROUTES, findNonOperationRoute } from '../../../src/server/services/api-catalog/nonOperationRoutes';
import { normalizeRouteShape } from '../../../src/shared/api/contracts/api-catalog/routeShape';

describe('API catalog coverage (#321)', () => {
  let coverage: ApiCatalogCoverage;
  const baseline = new Set(readUndescribedBaseline());

  beforeAll(async () => {
    coverage = await computeApiCatalogCoverage();
  });

  it('every new route carries a description (or: npx tsx scripts/ci/apiCatalogCoverage.ts --write, only to remove lines)', () => {
    const newUndescribed = coverage.undescribed.filter((key) => !baseline.has(key));
    expect(newUndescribed).toEqual([]);
  });

  it('the baseline only lists routes that exist and are still undescribed', () => {
    const undescribed = new Set(coverage.undescribed);
    expect([...baseline].filter((key) => !undescribed.has(key))).toEqual([]);
  });

  it('describes the Phase 1 pilot routes', () => {
    for (const key of ['GET /api/users', 'POST /api/users', 'PUT /api/users/:id/roles', 'GET /api/roles', 'GET /api/api-catalog/settings']) {
      expect(coverage.described).toContain(key);
    }
  });

  it('every "not an operation" entry has a known reason and still matches a live route (#321 Phase 2)', () => {
    const routes = collectApiRoutes().filter((route) => route.method !== 'ALL');
    const stale = NON_OPERATION_ROUTES.filter((entry) => {
      if (!(NON_OPERATION_REASONS as readonly string[]).includes(entry.reason)) return true;
      return !routes.some((route) => findNonOperationRoute(route.method, route.path) === entry);
    });
    expect(stale.map((entry) => `${entry.method} ${entry.path}`)).toEqual([]);
  });

  it('no route is both described and marked "not an operation"', () => {
    const marked = coverage.described.filter((key) => {
      const [method, ...rest] = key.split(' ');
      return findNonOperationRoute(method!, rest.join(' '));
    });
    expect(marked).toEqual([]);
  });

  it('no two "not an operation" entries mark the same shape', () => {
    const keys = NON_OPERATION_ROUTES.map((entry) => `${entry.method} ${normalizeRouteShape(entry.path)}`);
    expect(keys.filter((key, index) => keys.indexOf(key) !== index)).toEqual([]);
  });
});
