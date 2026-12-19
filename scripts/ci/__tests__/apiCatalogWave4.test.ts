import { beforeAll, describe, expect, it } from 'vitest';
import { computeApiCatalogCoverage } from '../apiCatalogCoverage';
import { operationRegistry, runOperation, type OperationDefinition } from '../../../src/server/services/api-catalog/operationRegistry';
import { awaitBuiltInOperationsRegistered } from '../../../src/server/services/api-catalog/builtInOperations';
import { searchOperations } from '../../../src/server/services/api-catalog/operationSearch';

/** #581 Phase 2 wave 4 — platform layout, cache, PWA, workflow secrets and business hours (wave-4-tasks.md). */

let OPERATIONS: OperationDefinition[];

beforeAll(async () => {
  await awaitBuiltInOperationsRegistered();
  OPERATIONS = operationRegistry.list();
});

const WAVE_4_PREFIX = /^\/api\/(platform|cache|pwa|workflows\/secret-references|workflow-business-hours-calendar)(\/|$)/;

describe('wave 4 coverage (#581)', () => {
  it('leaves no wave-4 route undescribed (the old leftovers were decided in #31 Phase 2)', async () => {
    const left = (await computeApiCatalogCoverage()).undescribed
      .filter((key) => WAVE_4_PREFIX.test(key.split(' ')[1] ?? ''));
    expect(left).toEqual([]);
  });

  it('marks every wave-4 change sensitive', () => {
    const changes = OPERATIONS.filter((operation) => /^core\.(platform|cache|pwa|workflowSecrets|businessHours)\./.test(operation.id))
      .filter((operation) => operation.routes.some((route) => route.method !== 'GET'));
    expect(changes.length).toBeGreaterThan(10);
    for (const operation of changes) expect(operation.risk, operation.id).toBe('sensitive');
  });
});

describe('wave 4 composite run() bodies (#581)', () => {
  const dispatch = async (request: unknown) => ({ statusCode: 200, body: request });

  it('duplicates a portal with the route body field names', async () => {
    const operation = operationRegistry.get('core.platform.duplicatePortal')!;
    const result = await runOperation(operation, { segment: 'public', targetSegment: 'staff', targetName: 'Staff' }, { dispatch });
    expect(result.body).toEqual({ method: 'POST', path: '/api/platform/portals/public/duplicate', body: { segment: 'staff', name: 'Staff' } });
  });

  it('renames a navigation: the old id in the path, the new one in the body', async () => {
    const operation = operationRegistry.get('core.platform.renameNavigation')!;
    const result = await runOperation(operation, { currentId: 'main', newId: 'public-main' }, { dispatch });
    expect(result.body).toEqual({ method: 'POST', path: '/api/platform/navigations/main/rename', body: { id: 'public-main' } });
  });
});

/** Phrasings worded differently from the example prompts; the right operation is in the top 5. */
const PROMPTS: Array<[string, string]> = [
  ['flush the cache', 'core.cache.clear'],
  ['کش را خالی کن', 'core.cache.clear'],
  ['is redis connected', 'core.cache.status'],
  ['copy the public portal', 'core.platform.duplicatePortal'],
  ['which page opens at this URL', 'core.platform.listRouteBindings'],
  ['what languages are available', 'core.platform.cultures'],
  ['which fonts are installed', 'core.platform.listWebFonts'],
  ['working days for workflow deadlines', 'core.businessHours.get'],
  ['روزهای کاری را تغییر بده', 'core.businessHours.set'],
  ['secrets that workflows can use', 'core.workflowSecrets.list'],
  ['limit editors to 20 operations an hour', 'core.apiCatalog.createQuota'],
  ['what call limits exist', 'core.apiCatalog.listQuotas'],
];

describe('wave 4 search quality (#581)', () => {
  it.each(PROMPTS)('"%s" finds %s in the top 5', (prompt, expected) => {
    const top = searchOperations(prompt, OPERATIONS, 5).map((operation) => operation.id);
    expect(top, `top 5: ${top.join(', ')}`).toContain(expected);
  });
});
