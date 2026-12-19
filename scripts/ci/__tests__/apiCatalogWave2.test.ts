import { beforeAll, describe, expect, it } from 'vitest';
import { computeApiCatalogCoverage } from '../apiCatalogCoverage';
import { operationRegistry, type OperationDefinition } from '../../../src/server/services/api-catalog/operationRegistry';
import { awaitBuiltInOperationsRegistered } from '../../../src/server/services/api-catalog/builtInOperations';
import { searchOperations } from '../../../src/server/services/api-catalog/operationSearch';

/** #321 Phase 2 wave 2 — the everyday modules are covered, and only the agreed routes are left out (Q3). */

let OPERATIONS: OperationDefinition[];

beforeAll(async () => {
  await awaitBuiltInOperationsRegistered();
  OPERATIONS = operationRegistry.list();
});

/** Modules this wave describes in full. */
const WAVE_2_PREFIX = /^\/api\/(feedback|workbooks|profile|record-policy|dashboard|about|user-message-dispatches|admin\/user-message-dispatches|db-enrichment|retention|http-connections)(\/|$)/;

describe('wave 2 coverage (#321 Phase 2)', () => {
  it('leaves no wave-2 route undescribed (the old leftovers were decided in #31 Phase 2)', async () => {
    const left = (await computeApiCatalogCoverage()).undescribed
      .filter((key) => WAVE_2_PREFIX.test(key.split(' ')[1] ?? ''));
    expect(left).toEqual([]);
  });
});

/** Phrasings people use, worded differently from the example prompts; the right operation is in the top 5. */
const PROMPTS: Array<[string, string]> = [
  ['report a problem with the login page', 'core.feedback.send'],
  ['یک ایراد در صفحهٔ ورود گزارش بده', 'core.feedback.send'],
  ['status of the feedback I sent', 'core.feedback.mine'],
  ['new feedback tickets waiting for staff', 'core.feedback.inbox'],
  ['تیکت ۳۴ را رد کن', 'core.feedback.setStatus'],
  ['give feedback ticket 34 to Sara', 'core.feedback.assign'],
  ['share the budget spreadsheet with Ali', 'core.workbooks.share'],
  ['کارپوشهٔ بودجه را با علی به اشتراک بگذار', 'core.workbooks.share'],
  ['make a new workbook', 'core.workbooks.create'],
  ['change my mobile number', 'core.profile.setField'],
  ['شماره موبایلم را عوض کن', 'core.profile.setField'],
  ['why am I not allowed to see this order', 'core.recordPolicy.explain'],
  ['what version is installed', 'core.about.get'],
  ['نسخهٔ نصب‌شده چیست', 'core.about.get'],
  ['publish the purchase workflow', 'core.workflows.publish'],
  ['گردش کار خرید را منتشر کن', 'core.workflows.publish'],
  ['archive the old workflow', 'core.workflows.archive'],
  ['what would unpublishing this workflow affect', 'core.workflows.unpublishImpact'],
  ['is the reporting database reachable', 'core.dataSources.test'],
  ['take the orders API offline', 'core.dataApi.unpublish'],
  ['call the SMS service', 'core.httpConnections.call'],
  ['did the welcome email reach Ali', 'core.messageDispatches.all'],
  ['how much would retention clean up', 'core.retention.dryRun'],
  ['questions the AI has about our database', 'core.dbEnrichment.questions'],
  ['پایگاه دادهٔ اصلی را مستند کن', 'core.dbEnrichment.start'],
];

describe('wave 2 search quality (#321 Phase 2)', () => {
  it.each(PROMPTS)('"%s" finds %s in the top 5', (prompt, expected) => {
    const top = searchOperations(prompt, OPERATIONS, 5).map((operation) => operation.id);
    expect(top, `top 5: ${top.join(', ')}`).toContain(expected);
  });
});
