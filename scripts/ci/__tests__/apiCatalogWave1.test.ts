import { beforeAll, describe, expect, it } from 'vitest';
import type { OperationDefinition } from '../../../src/server/services/api-catalog/operationRegistry';
import { collectApiRoutes } from '../apiInventory';
import { computeApiCatalogCoverage } from '../apiCatalogCoverage';
import { operationRegistry } from '../../../src/server/services/api-catalog/operationRegistry';
import { awaitBuiltInOperationsRegistered } from '../../../src/server/services/api-catalog/builtInOperations';
import { normalizeRouteShape } from '../../../src/shared/api/contracts/api-catalog/routeShape';
import { searchOperations } from '../../../src/server/services/api-catalog/operationSearch';

/**
 * #321 Phase 2 wave 1 — every built-in operation is sound, and the wave-1 modules are fully covered.
 * The description bar itself is checked for every operation in apiCatalogDescriptionBar.test.ts.
 */

let OPERATIONS: OperationDefinition[];

beforeAll(async () => {
  await awaitBuiltInOperationsRegistered();
  OPERATIONS = operationRegistry.list();
});
const shape = (method: string, path: string) => `${method.toUpperCase()} ${normalizeRouteShape(path)}`;

/** Route prefixes of the wave-1 modules (spec FR-1). */
const WAVE_1_PREFIX = /^\/api\/(roles|users|scope-memberships|base-info|workflow-work-items|work-item-saved-filters|work-item-delegation-rules|personal-inbox|notifications|direct-messages|workflow-runtime|jobs|agent-tasks|scheduler|logs|record-events|boot|ready|slots|release-info|client-diagnostics|sample-mock)(\/|$)/;

describe('built-in operations (#321 Phase 2)', () => {
  it('only name routes that exist in Express (core; package routes are made by CRUD-Gen at run time)', () => {
    const live = new Set(collectApiRoutes().map((route) => shape(route.method, route.path)));
    const missing = OPERATIONS.filter((operation) => operation.id.startsWith('core.')).flatMap((operation) => operation.routes
      .filter((route) => !live.has(shape(route.method, route.path)))
      .map((route) => `${operation.id}: ${route.method} ${route.path}`));
    expect(missing).toEqual([]);
  });

  it('only point at operations that exist ("from core.x.y")', () => {
    const ids = new Set(OPERATIONS.map((operation) => operation.id));
    const dangling: string[] = [];
    for (const operation of OPERATIONS) {
      const text = [operation.summary, operation.purpose, ...Object.values(operation.input.properties).map((property) => property.description ?? '')].join(' ');
      for (const match of text.matchAll(/\b((?:core|shop)\.[a-zA-Z]+\.[a-zA-Z]+)\b/g)) {
        if (!ids.has(match[1]!)) dangling.push(`${operation.id} -> ${match[1]}`);
      }
    }
    expect(dangling).toEqual([]);
  });

  it('leave no wave-1 route undescribed', async () => {
    const left = (await computeApiCatalogCoverage()).undescribed.filter((key) => WAVE_1_PREFIX.test(key.split(' ')[1] ?? ''));
    expect(left).toEqual([]);
  });
});

/** Phrasings people use, worded differently from the example prompts; the right operation is in the top 5. */
const PROMPTS: Array<[string, string]> = [
  ['what tasks are waiting for my approval', 'core.workItems.inbox'],
  ['کارهایی که منتظر تأیید من هستند', 'core.workItems.inbox'],
  ['approve request 42', 'core.workItems.complete'],
  ['درخواست ۴۲ را رد کن', 'core.workItems.complete'],
  ['give task 42 to Sara instead', 'core.workItems.reassign'],
  ['کار ۴۲ را به سارا ارجاع بده', 'core.workItems.forward'],
  ['who covers for me while on vacation', 'core.workItems.delegations'],
  ['من هفتهٔ بعد مرخصی هستم کارهایم را به علی بده', 'core.workItems.delegate'],
  ['comments on task 42', 'core.workItems.comments'],
  ['unread messages in my inbox', 'core.inbox.list'],
  ['این پیام را بایگانی کن', 'core.inbox.moveToFolder'],
  ['new folder in my inbox', 'core.inbox.createFolder'],
  ['how many notifications are unread', 'core.notifications.unreadCount'],
  ['همهٔ اعلان‌هایم را خوانده کن', 'core.notifications.markAllRead'],
  ['email me escalations', 'core.notifications.setPreference'],
  ['send a message to Ali', 'core.messages.start'],
  ['به سارا پیام بده', 'core.messages.start'],
  ['add a new role called reviewers', 'core.roles.create'],
  ['نقش تست را حذف کن', 'core.roles.delete'],
  ['set the region of user Ali', 'core.users.setAttribute'],
  ['who are the members of the finance unit', 'core.scopeMemberships.list'],
  ['علی را عضو واحد مالی کن', 'core.scopeMemberships.add'],
  ['add a city to base info', 'core.baseInfo.create'],
  ['شهر آبادان را غیرفعال کن', 'core.baseInfo.setActive'],
  ['rename a base info item', 'core.baseInfo.update'],
  ['which workflow runs failed today', 'core.workflowRuns.list'],
  ['گردش کار مرخصی را شروع کن', 'core.workflowRuns.start'],
  ['pause workflow run 15', 'core.workflowRuns.suspend'],
  ['retry the failed step', 'core.workflowRuns.retryStep'],
  ['which work items are past their deadline', 'core.workflowRuns.slaViolations'],
  ['dead letters that are still open', 'core.workflowRuns.deadLetters'],
  ['failed background jobs', 'core.jobs.list'],
  ['کار پس‌زمینهٔ ۸۸ را دوباره اجرا کن', 'core.jobs.retry'],
  ['what is scheduled to run at night', 'core.scheduler.list'],
  ['disable the nightly cleanup task', 'core.scheduler.updateTask'],
  ['run the backup task immediately', 'core.scheduler.runNow'],
  ['errors in the server log today', 'core.logs.list'],
  ['خطاهای لاگ امروز', 'core.logs.list'],
  ['who changed this record', 'core.recordEvents.list'],
  ['تاریخچهٔ تغییرات این رکورد', 'core.recordEvents.list'],
];

describe('operation search quality (#321 Phase 2)', () => {
  it.each(PROMPTS)('"%s" finds %s in the top 5', (prompt, expected) => {
    const top = searchOperations(prompt, OPERATIONS, 5).map((operation) => operation.id);
    expect(top, `top 5: ${top.join(', ')}`).toContain(expected);
  });
});
