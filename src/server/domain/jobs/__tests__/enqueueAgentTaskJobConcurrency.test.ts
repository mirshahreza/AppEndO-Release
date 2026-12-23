import { Sequelize } from 'sequelize';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ sequelize: null as unknown }));
vi.mock('../../../db/controlPlaneSequelize', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../db/controlPlaneSequelize')>()),
  getControlPlaneSequelize: () => db.sequelize,
}));
const wake = vi.hoisted(() => vi.fn());
vi.mock('../../../services/jobs/jobWorker.service', () => ({ wakeJobWorker: wake }));

import {
  claimNextAgentTaskJob,
  claimNextPendingJob,
  completeJob,
  enqueueAgentTaskJob,
  enqueueAgentTaskResumeJob,
  enqueueRetentionJob,
  MAX_OPEN_AGENT_TASKS_PER_USER,
  parseAgentTaskJobPayload,
} from '../jobRepository';
import { getJobModel } from '../jobSequelizeModel';

let sequelize: Sequelize;

beforeEach(async () => {
  vi.clearAllMocks();
  sequelize = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
  db.sequelize = sequelize;
  const model = getJobModel(sequelize);
  // SQLite counts only an INTEGER key up by itself.
  await sequelize.query(`CREATE TABLE base_jobs (id INTEGER PRIMARY KEY AUTOINCREMENT, ${
    Object.values(model.getAttributes()).map((column) => column.field).filter((name) => name !== 'id').join(', ')
  })`);
});

afterEach(async () => { await sequelize.close(); });

let taskNumber = 0;
const taskOf = (actorUserId: number) => ({
  taskId: `task-${taskNumber += 1}`,
  attemptId: 'attempt-1',
  actorUserId,
  mode: 'agent' as const,
  messages: [{ role: 'user' as const, content: 'do the thing' }],
  executionProfile: 'agent_implement',
});
const claimUser = async (): Promise<number | null> => {
  const job = await claimNextAgentTaskJob();
  return job ? Number(job.created_by) : null;
};

describe('#203 — background agent tasks take fair turns', () => {
  it('a user has at most ten open tasks, others are not counted, and the worker is woken', async () => {
    for (let i = 0; i < MAX_OPEN_AGENT_TASKS_PER_USER; i += 1) await enqueueAgentTaskJob(taskOf(7));
    expect(wake).toHaveBeenCalledTimes(MAX_OPEN_AGENT_TASKS_PER_USER);
    await expect(enqueueAgentTaskJob(taskOf(7))).rejects.toThrow(/already have 10 background agent task/i);
    await expect(enqueueAgentTaskJob(taskOf(8))).resolves.toBeGreaterThan(0);
  });

  it('#243 — a resume job is not capped, and carries the run it goes on with', async () => {
    for (let i = 0; i < MAX_OPEN_AGENT_TASKS_PER_USER; i += 1) await enqueueAgentTaskJob(taskOf(7));
    const id = await enqueueAgentTaskResumeJob({ ...taskOf(7), resumeRunId: 'run-1' });
    const row = await getJobModel(sequelize).findOne({ where: { id: String(id) }, raw: true });
    expect(parseAgentTaskJobPayload(row!.payloadJson)).toMatchObject({ actorUserId: 7, resumeRunId: 'run-1' });
  });

  it('a user with many tasks runs two of them, and one with a single task does not wait behind the rest', async () => {
    for (let i = 0; i < 6; i += 1) await enqueueAgentTaskJob(taskOf(1));
    await enqueueAgentTaskJob(taskOf(2));
    expect([await claimUser(), await claimUser(), await claimUser(), await claimUser()]).toEqual([1, 2, 1, null]);
  });

  it('with one place, users alternate instead of emptying the oldest queue first', async () => {
    for (let i = 0; i < 3; i += 1) await enqueueAgentTaskJob(taskOf(1));
    for (let i = 0; i < 2; i += 1) await enqueueAgentTaskJob(taskOf(2));
    const order: number[] = [];
    for (let job = await claimNextAgentTaskJob(); job; job = await claimNextAgentTaskJob()) {
      order.push(Number(job.created_by));
      await completeJob(job.id, null);
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    expect(order).toEqual([1, 2, 1, 2, 1]);
  });

  it('agent tasks and other jobs do not take each other\'s jobs', async () => {
    await enqueueAgentTaskJob(taskOf(1));
    await enqueueRetentionJob({ jobType: 'log_retention', dryRun: true });
    expect((await claimNextPendingJob())?.job_type).toBe('log_retention');
    expect(await claimNextPendingJob()).toBeUndefined();
    expect((await claimNextAgentTaskJob())?.job_type).toBe('agent_task');
  });
});
