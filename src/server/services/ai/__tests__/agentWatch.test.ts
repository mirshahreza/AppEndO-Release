import { Sequelize } from 'sequelize';
import { expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ sequelize: null as unknown }));
vi.mock('../../../db/controlPlaneSequelize', () => ({ getControlPlaneSequelize: () => db.sequelize }));
vi.mock('../../../domain/users/userQueryHelpers', () => ({ loadUsernameMap: async () => new Map([[7, 'sara']]) }));
const send = vi.hoisted(() => vi.fn(async (_input: Record<string, unknown>) => undefined));
vi.mock('../../notifications/notificationDispatch', () => ({ dispatchNotificationForRole: send }));

import { getAiAgentRunModel } from '../../../domain/ai/aiControlPlaneSequelizeModels';
import { getApiCatalogModels } from '../../../domain/api-catalog/apiCatalogSequelizeModels';
import { getUserNotificationModel } from '../../../domain/users/userSequelizeModels';
import { AGENT_WATCH_SOURCE, findAlerts, watchAgentsOnce } from '../agentWatch';

/** #203 — admins are told once when the assistant behaves unusually. */

const call = (over = {}) => ({ userId: '7', operationId: 'shop-demo.orders.add', approval: 'approved', outcome: 'ok', count: 50, ...over });
const QUIET = { failed: 0, ended: 0 };
const shop = () => 'shop-demo';

it('finds many changes, many refusals, a failing package and failing background runs', () => {
  expect(findAlerts([call()], QUIET, shop)).toEqual([{ rule: 'changes', target: '7', count: 50 }]);
  expect(findAlerts([call({ count: 49 }), call({ approval: 'none', count: 500 })], QUIET, shop)).toEqual([]);
  expect(findAlerts([call({ outcome: 'refused', count: 30 })], QUIET, shop)).toEqual([{ rule: 'refusals', target: '7', count: 30 }]);
  expect(findAlerts([call({ outcome: 'error', count: 20 })], QUIET, shop)).toEqual([{ rule: 'packageErrors', target: 'shop-demo', count: 20 }]);
  // Few errors among many calls are normal.
  expect(findAlerts([call({ outcome: 'error', count: 20 }), call({ approval: 'none', count: 30 })], QUIET, shop)).toEqual([]);
  expect(findAlerts([], { failed: 10, ended: 20 }, shop)).toEqual([{ rule: 'failedRuns', target: 'all', count: 10 }]);
  expect(findAlerts([], { failed: 10, ended: 21 }, shop)).toEqual([]);
});

it('tells admins once in six hours, in words they understand', async () => {
  const sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
  db.sequelize = sequelize;
  const { callLog } = getApiCatalogModels(sequelize);
  await callLog.sync();
  await getAiAgentRunModel(sequelize).sync();
  await getUserNotificationModel(sequelize).sync();
  const now = new Date();
  await callLog.bulkCreate(Array.from({ length: 50 }, (_, index) => ({
    id: `c${index}`, userId: 7, operationId: 'x', approval: 'approved', outcome: 'ok', createdAt: now,
  })) as never);
  expect(await watchAgentsOnce(now)).toEqual([{ rule: 'changes', target: '7', count: 50 }]);
  const sent = send.mock.calls[0]![0];
  expect(sent).toMatchObject({ roleId: 'ADMIN', eventType: AGENT_WATCH_SOURCE });
  expect((await (sent as unknown as { textFor: (userId: number) => Promise<{ body: string }> }).textFor(1)).body).toContain('50 changes for sara');
  await getUserNotificationModel(sequelize).create({
    userId: 1, title: 't', body: 'b', source: AGENT_WATCH_SOURCE, metadataJson: JSON.stringify(sent.metadata), createdAt: now,
  } as never);
  expect(await watchAgentsOnce(now)).toEqual([]);
  expect(send).toHaveBeenCalledTimes(1);
  await sequelize.close();
});
