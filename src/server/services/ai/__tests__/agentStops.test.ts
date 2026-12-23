import { Sequelize } from 'sequelize';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const driver = vi.hoisted(() => ({ runStream: vi.fn() }));
vi.mock('../agent.service', () => ({ AgentService: class { runStream = driver.runStream; } }));
const wake = vi.hoisted(() => vi.fn());
vi.mock('../../jobs/jobWorker.service', () => ({ wakeJobWorker: wake }));
vi.mock('../../../domain/users/userQueryHelpers', () => ({ loadUsernameMap: async (ids: number[]) => new Map(ids.map((id) => [id, `user${id}`])) }));
vi.mock('../../../domain/users/userRepository', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../domain/users/userRepository')>()),
  findAuthUserRecordById: async (id: number) => (id === 404 ? undefined : { id }),
}));

import { currentRunAbortSignal } from '../../../../core/ai/agent/runAbort';
import { getAgentOverrideModel } from '../../../domain/ai/agentOverrideSequelizeModels';
import { getAgentStopModel } from '../../../domain/ai/agentStopSequelizeModels';
import { getAiAgentRunModel } from '../../../domain/ai/aiControlPlaneSequelizeModels';
import { apiCatalogRepository } from '../../../domain/api-catalog/apiCatalogRepository';
import {
  configureRecordEventSequelizeForTests,
  ensureRecordEventTables,
  getRecordEventModel,
  resetRecordEventModelCacheForTests,
} from '../../../domain/record-events/recordEventSequelizeModels';
import { operationRegistry, type OperationDefinition } from '../../api-catalog/operationRegistry';
import { configureAgentOverridesSequelizeForTests } from '../agentOverrides.service';
import { driveAgentRun } from '../agentRunDriver';
import { claimWaitingAgentRun, configureAgentRunsSequelizeForTests, readAgentRun, startAgentRun, subscribeAgentRun } from '../agentRuns';
import { AgentStoppedError, assertAgentMayWork, configureAgentStopsSequelizeForTests } from '../agentStopGate';
import { liftAgentStop, listAgentStops, stopAgents } from '../agentStops.service';

/** #203 — the emergency stop: nothing new starts, and running work ends before its next step. */

const ADMIN = 1;
const AGENT = { key: 'core.studio-assistant', version: 1 };
const ORDERS: OperationDefinition = {
  id: 'shop-demo.orders.list', catalogId: 'shop-demo', routes: [{ method: 'GET', path: '/api/x' }], summary: 's', purpose: 'p',
  titleKey: 't', examplesKey: 'e', input: { type: 'object', properties: {}, additionalProperties: false }, risk: 'read',
};
const start = (userId = 7) => startAgentRun({ agent: AGENT, userId, trigger: 'chat' });

let sequelize: Sequelize;

beforeEach(async () => {
  resetRecordEventModelCacheForTests();
  sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
  configureRecordEventSequelizeForTests(sequelize);
  configureAgentRunsSequelizeForTests(sequelize);
  configureAgentOverridesSequelizeForTests(sequelize);
  configureAgentStopsSequelizeForTests(sequelize);
  await ensureRecordEventTables(sequelize);
  await getAgentOverrideModel(sequelize).sync();
  await getAiAgentRunModel(sequelize).sync();
  await getAgentStopModel(sequelize).sync();
  vi.spyOn(apiCatalogRepository, 'listCatalogs').mockResolvedValue([{ packageId: 'shop-demo' }] as never);
  operationRegistry.registerPackage('shop-demo', [ORDERS]);
  driver.runStream.mockReset();
  wake.mockReset();
});

afterEach(async () => {
  operationRegistry.unregisterPackage('shop-demo');
  configureRecordEventSequelizeForTests(null);
  configureAgentRunsSequelizeForTests(null);
  configureAgentOverridesSequelizeForTests(null);
  configureAgentStopsSequelizeForTests(null);
  resetRecordEventModelCacheForTests();
  vi.restoreAllMocks();
  await sequelize.close();
});

describe('#203 — emergency stop', () => {
  it('for everyone: no run starts for anyone, admins too, until it is lifted', async () => {
    const stop = await stopAgents({ scope: 'all', reason: 'odd answers' }, ADMIN);
    expect(stop).toMatchObject({ scope: 'all', targetKey: '', reason: 'odd answers', createdByLabel: 'user1' });
    await expect(start()).rejects.toBeInstanceOf(AgentStoppedError);
    await expect(start(ADMIN)).rejects.toBeInstanceOf(AgentStoppedError);
    await liftAgentStop(stop.id, ADMIN);
    expect(wake).toHaveBeenCalled();
    await (await start()).end('completed');
  });

  it('for a user or a package: only their work is held', async () => {
    await stopAgents({ scope: 'user', targetKey: '7' }, ADMIN);
    await expect(start(7)).rejects.toBeInstanceOf(AgentStoppedError);
    await (await start(8)).end('completed');
    await stopAgents({ scope: 'package', targetKey: 'shop-demo' }, ADMIN);
    await expect(assertAgentMayWork({ userId: 8, operationIds: [ORDERS.id] })).rejects.toBeInstanceOf(AgentStoppedError);
    await expect(assertAgentMayWork({ userId: 8, operationIds: ['core.users.list'] })).resolves.toBeUndefined();
    const { items, packages } = await listAgentStops();
    expect(items.map((item) => [item.scope, item.targetLabel])).toEqual([['package', null], ['user', 'user7']]);
    expect(packages).toEqual(['shop-demo']);
  });

  it('a running run ends before its next step, and its user is told why', async () => {
    const steps: string[] = [];
    let begun = () => undefined as void;
    const running = new Promise<void>((resolve) => { begun = resolve; });
    driver.runStream.mockImplementation(async () => {
      const signal = currentRunAbortSignal()!;
      steps.push('first');
      begun();
      await new Promise<void>((resolve) => { signal.addEventListener('abort', () => resolve()); });
      signal.throwIfAborted();
      steps.push('second');
      return {};
    });
    const run = await start();
    const events: Array<Record<string, unknown>> = [];
    subscribeAgentRun(run.runId, (item) => events.push(item.event));
    const other = await start(8);
    const driven = driveAgentRun(run, { body: { cultureId: 'ir' }, userId: 7 });
    await running;
    await stopAgents({ scope: 'user', targetKey: '7' }, ADMIN);
    await driven;
    expect(steps).toEqual(['first']);
    expect((await readAgentRun(run.runId))?.status).toBe('stopped');
    expect(events.find((event) => event.type === 'error')?.error).toContain('متوقف');
    expect(other.signal.aborted).toBe(false);
    await other.end('completed');
  });

  it('a stop of a package ends the runs that were allowed to use it', async () => {
    const run = await start();
    const other = await start();
    run.noteOperations([ORDERS.id]);
    await stopAgents({ scope: 'package', targetKey: 'shop-demo' }, ADMIN);
    expect([run.signal.aborted, other.signal.aborted]).toEqual([true, false]);
    await Promise.all([run.end('stopped'), other.end('completed')]);
  });

  it('a stop placed by another process reaches the run on its next heartbeat', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      const run = await start();
      await getAgentStopModel(sequelize).create({ scope: 'all', targetKey: '', reason: null, createdByUserId: null });
      vi.advanceTimersByTime(3_500);
      vi.useRealTimers();
      await vi.waitFor(() => expect(run.signal.aborted).toBe(true));
      expect(run.stoppedByAdmin()).toBe(true);
      await run.end('stopped');
    } finally {
      vi.useRealTimers();
    }
  });

  it('a run that waits for an approval does not go on; it ends', async () => {
    const run = await start();
    await run.pause('{}');
    await stopAgents({ scope: 'all' }, ADMIN);
    await expect(claimWaitingAgentRun(run.runId)).rejects.toBeInstanceOf(AgentStoppedError);
    expect((await readAgentRun(run.runId))?.status).toBe('stopped');
  });

  it('stopping twice is one stop; every stop and lift is in the record events', async () => {
    const first = await stopAgents({ scope: 'all', reason: 'r' }, ADMIN);
    expect((await stopAgents({ scope: 'all' }, ADMIN)).id).toBe(first.id);
    await liftAgentStop(first.id, ADMIN);
    await expect(liftAgentStop(first.id, ADMIN)).rejects.toMatchObject({ statusCode: 404 });
    expect(await getRecordEventModel(sequelize).count()).toBe(2);
  });

  it('refuses a target that does not exist', async () => {
    await expect(stopAgents({ scope: 'user' }, ADMIN)).rejects.toMatchObject({ statusCode: 400 });
    await expect(stopAgents({ scope: 'user', targetKey: '404' }, ADMIN)).rejects.toMatchObject({ statusCode: 404 });
    await expect(stopAgents({ scope: 'package', targetKey: 'nope' }, ADMIN)).rejects.toMatchObject({ statusCode: 404 });
  });
});
