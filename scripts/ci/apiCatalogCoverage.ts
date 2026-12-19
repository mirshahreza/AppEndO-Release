/**
 * #321 — API catalog coverage: which Express routes have no operation description yet.
 *
 *   npx tsx scripts/ci/apiCatalogCoverage.ts            print the report
 *   npx tsx scripts/ci/apiCatalogCoverage.ts --write    rewrite the baseline
 *
 * The baseline lists every route that is still undescribed. The guard test fails when a new route
 * is added without a description, or when a described route is still in the baseline (so the
 * list only shrinks). Forbidden surfaces (R4) are never described and never listed. Routes marked in
 * nonOperationRoutes.ts (plumbing, streams, files, samples, chat-excluded) count as covered.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectApiRoutes } from './apiInventory';
import { operationRegistry } from '../../src/server/services/api-catalog/operationRegistry';
import { awaitBuiltInOperationsRegistered } from '../../src/server/services/api-catalog/builtInOperations';
import { isForbiddenOperationPath } from '../../src/server/services/api-catalog/forbiddenSurfaces';
import { findNonOperationRoute } from '../../src/server/services/api-catalog/nonOperationRoutes';
import { normalizeRouteShape } from '../../src/shared/api/contracts/api-catalog/routeShape';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const UNDESCRIBED_BASELINE = path.join(REPO_ROOT, 'scripts', 'ci', 'api-catalog-undescribed-baseline.txt');

const shapeKey = (method: string, routePath: string): string => `${method.toUpperCase()} ${normalizeRouteShape(routePath)}`;

export type ApiCatalogCoverage = {
  total: number;
  forbidden: number;
  described: string[];
  nonOperation: string[];
  undescribed: string[];
};

export async function computeApiCatalogCoverage(): Promise<ApiCatalogCoverage> {
  await awaitBuiltInOperationsRegistered();
  const describedShapes = new Set([...operationRegistry.describedRouteKeys()].map((key) => {
    const [method, ...rest] = key.split(' ');
    return shapeKey(method!, rest.join(' '));
  }));
  const described: string[] = [];
  const nonOperation: string[] = [];
  const undescribed: string[] = [];
  let forbidden = 0;
  const routes = collectApiRoutes().filter((route) => route.method !== 'ALL');
  for (const route of routes) {
    const key = `${route.method} ${route.path}`;
    if (isForbiddenOperationPath(route.path)) {
      forbidden += 1;
    } else if (describedShapes.has(shapeKey(route.method, route.path))) {
      described.push(key);
    } else if (findNonOperationRoute(route.method, route.path)) {
      nonOperation.push(key);
    } else {
      undescribed.push(key);
    }
  }
  return { total: routes.length, forbidden, described, nonOperation, undescribed };
}

export const readUndescribedBaseline = (): string[] => (
  fs.existsSync(UNDESCRIBED_BASELINE)
    ? fs.readFileSync(UNDESCRIBED_BASELINE, 'utf8').split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith('#'))
    : []
);

export const renderUndescribedBaseline = (undescribed: readonly string[]): string => [
  '# #321 — routes without an API catalog description (scripts/ci/apiCatalogCoverage.ts --write).',
  '# Only shrinks: describe a route next to it, then remove its line. New routes must be described.',
  ...[...undescribed].sort(),
  '',
].join('\n');

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const coverage = await computeApiCatalogCoverage();
  if (process.argv.includes('--write')) {
    fs.writeFileSync(UNDESCRIBED_BASELINE, renderUndescribedBaseline(coverage.undescribed));
    console.log(`Wrote ${path.relative(REPO_ROOT, UNDESCRIBED_BASELINE)} (${coverage.undescribed.length} routes).`);
  } else {
    console.log(`Routes: ${coverage.total} · forbidden: ${coverage.forbidden} · described: ${coverage.described.length} · not an operation: ${coverage.nonOperation.length} · undescribed: ${coverage.undescribed.length}`);
  }
}
