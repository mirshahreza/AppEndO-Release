import { Sequelize } from 'sequelize';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const notify = vi.hoisted(() => vi.fn(async (_input: Record<string, unknown>) => undefined));
const enqueueResume = vi.hoisted(() => vi.fn(async (_input: Record<string, unknown>) => 1));
vi.mock('../../notifications/notificationDispatch', () => ({ dispatchNotification: notify }));
vi.mock('../../../domain/jobs/jobRepository', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../domain/jobs/jobRepository')>()),
  enqueueAgentTaskResumeJob: enqueueResume,
}));

import { getAiAgentRunModel } from '../../../domain/ai/aiControlPlaneSequelizeModels';
import { getDelegatedGrantModel } from '../../../domain/ai/delegatedGrantSequelizeModels';
import { configureAgentRunsSequelizeForTests } from '../agentRuns';
import { denyOverdueApprovals, remindEndingGrants } from '../backgroundAgentSweep';
import { configureDelegatedGrantsSequelizeForTests } from '../delegatedGrants.service';

/** #243 — no answer in 72 hours is a no; a grant about to end is announced once. */

const HOUR = 3_600_000;
let sequelize: Sequelize;

beforeEach(async () => {
  notify.mockClear();
  enqueueResume.mockClear();
  sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false, pool: { max: 1, min: 1, idle: 60_000 } });
  configureAgentRunsSequelizeForTests(sequelize);
  configureDelegatedGrantsSequelizeForTests(sequelize);
  await getAiAgentRunModel(sequelize).sync();
  await getDelegatedGrantModel(sequelize).sync();
});

afterEach(async () => {
  configureAgentRunsSequelizeForTests(null);
  configureDelegatedGrantsSequelizeForTests(null);
  await sequelize.close();
});

const waiting = (runKey: string, hours: number, trigger = 'job') => getAiAgentRunModel(sequelize).create({
  runKey, userId: '7', trigger, status: 'waiting_approval', heartbeatAt: new Date(Date.now() - hours * HOUR),
  resumeState: JSON.stringify({
    request: {},
    pause: { approvals: [{ approvalId: `${runKey}-1` }, { approvalId: `${runKey}-2` }] },
    decisions: { [`${runKey}-1`]: 'approved' },
    agentTask: { taskId: runKey, title: 'Weekly' },
  }),
} as never);

describe('approvals nobody answered', () => {
  it('are denied after 72 hours in a background run, which goes on; earlier answers stay', async () => {
    await waiting('late', 73);
    await waiting('fresh', 71);
    await waiting('chat', 200, 'chat');
    expect(await denyOverdueApprovals()).toBe(1);
    const row = await getAiAgentRunModel(sequelize).findOne({ where: { runKey: 'late' } });
    expect(JSON.parse(row!.resumeState!).decisions).toEqual({ 'late-1': 'approved', 'late-2': 'denied' });
    await vi.waitFor(() => expect(enqueueResume).toHaveBeenCalledWith(expect.objectContaining({ taskId: 'late', resumeRunId: 'late' })));
    expect(enqueueResume).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ userId: 7, title: expect.stringContaining('Weekly') }));
    expect(await denyOverdueApprovals()).toBe(0);
  });
});

describe('grants about to end', () => {
  it('are announced once, seven days before, but not those of a task that runs once', async () => {
    const grant = (grantKey: string, days: number, over = {}) => getDelegatedGrantModel(sequelize).create({
      grantKey, ownerUserId: '7', subjectKind: 'scheduled_action', subjectId: grantKey, title: grantKey, operations: '[]', maxRisk: 'read',
      createdVia: 'chat', expiresAt: new Date(Date.now() + days * 24 * HOUR), ...over,
    } as never);
    await grant('soon', 6);
    await grant('later', 8);
    await grant('ended', -1);
    await grant('revoked', 6, { revokedAt: new Date() });
    await grant('task', 6, { subjectKind: 'agent_task' });
    expect(await remindEndingGrants()).toBe(1);
    expect(notify).toHaveBeenCalledWith(expect.objectContaining({ title: 'Your permission ends soon: soon' }));
    expect(await remindEndingGrants()).toBe(0);
  });
});
