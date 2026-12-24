import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  list: vi.fn(), fail: vi.fn(async () => undefined), complete: vi.fn(async () => undefined), run: vi.fn(), notify: vi.fn(async () => undefined),
}));
// No culture kept for anyone: the application's default.
vi.mock('../../../domain/attributes/valueRepository', () => ({ listUserAttributeRows: async () => [], upsertUserAttributeValue: vi.fn() }));
vi.mock('../../../domain/jobs/jobRepository', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../domain/jobs/jobRepository')>()),
  listRunningAgentTaskJobs: m.list, failJob: m.fail, completeJob: m.complete,
}));
vi.mock('../../ai/agentRuns', () => ({ readAgentRun: m.run }));
vi.mock('../../notifications/notificationDispatch', () => ({ dispatchNotification: m.notify }));

import { settleInterruptedAgentJobs } from '../agentTaskRecovery';

/** #203 — a background task whose server stopped does not stay "running" for ever. */

const job = (over = {}, envelope = {}) => ({
  id: 5, started_at: new Date(Date.now() - 3 * 60_000).toISOString(), result_json: '{"runId":"r1"}',
  payload_json: JSON.stringify({ taskId: 't', attemptId: 'a', actorUserId: 7, title: 'Weekly', messages: [], ...envelope }), ...over,
});

beforeEach(() => { vi.clearAllMocks(); });

describe('settleInterruptedAgentJobs', () => {
  it('leaves a task alone while its run is alive, or has just started', async () => {
    m.list.mockResolvedValue([job()]);
    m.run.mockResolvedValue({ status: 'running' });
    expect(await settleInterruptedAgentJobs()).toBe(0);
    m.list.mockResolvedValue([job({ result_json: null })]);
    expect(await settleInterruptedAgentJobs()).toBe(0);
    expect(m.fail).not.toHaveBeenCalled();
  });

  it('fails a task that was cut off and tells its user; scheduled runs and workflow steps settle themselves', async () => {
    m.list.mockResolvedValue([job()]);
    m.run.mockResolvedValue({ status: 'interrupted', error: null });
    expect(await settleInterruptedAgentJobs()).toBe(1);
    expect(m.fail).toHaveBeenCalledWith(5, expect.stringContaining('server stopped'));
    expect(m.notify).toHaveBeenCalledWith(expect.objectContaining({ userId: 7, title: expect.stringContaining('Weekly') }));
    m.list.mockResolvedValue([job({}, { scheduled: { actionId: 'x', timeZone: 'UTC' } })]);
    await settleInterruptedAgentJobs();
    m.list.mockResolvedValue([job({}, { workflowStep: { subjectId: 'wf:x' } })]);
    await settleInterruptedAgentJobs();
    expect(m.fail).toHaveBeenCalledTimes(3);
    expect(m.notify).toHaveBeenCalledTimes(1);
  });

  it('closes the job of a run that ended or waits for approval', async () => {
    m.list.mockResolvedValue([job()]);
    m.run.mockResolvedValue({ status: 'waiting_approval' });
    await settleInterruptedAgentJobs();
    expect(m.complete).toHaveBeenCalledWith(5, { outcome: 'waiting_approval', runId: 'r1' });
    expect(m.notify).not.toHaveBeenCalled();
  });
});
