import { beforeEach, describe, expect, it, vi } from 'vitest';

type Job = { id: number; job_type: string; user: number; payload_json: string };
const queue = vi.hoisted(() => ({ agent: [] as unknown[], other: [] as unknown[], places: 8 }));
const repo = vi.hoisted(() => ({ completeJob: vi.fn(async () => undefined), failJob: vi.fn(async () => undefined) }));
// No culture kept for anyone: the application's default.
vi.mock('../../../domain/attributes/valueRepository', () => ({ listUserAttributeRows: async () => [], upsertUserAttributeValue: vi.fn() }));
vi.mock('../../../domain/jobs/jobRepository', () => ({
  ...repo,
  claimNextAgentTaskJob: async () => queue.agent.shift(),
  claimNextPendingJob: async () => queue.other.shift(),
  isJobCancelRequested: async () => false,
  markJobCancelled: vi.fn(),
  noteJobAgentRun: vi.fn(),
  parseAgentTaskJobPayload: (raw: string) => JSON.parse(raw),
  parseServerFunctionJobPayload: () => ({ functionId: 'f' }),
  updateJobProgress: vi.fn(async () => undefined),
}));
const run = vi.hoisted(() => vi.fn());
vi.mock('../agentTaskJobExecutor', () => ({ executeAgentTaskForJob: run }));
const other = vi.hoisted(() => vi.fn());
vi.mock('../jobServerFunctionExecutor', () => ({ executeManagedFunctionForJob: other }));
vi.mock('../../../../core/ai/AiManager', () => ({ aiManager: { getSettings: () => ({ agent: { backgroundRunsAtOnce: queue.places } }) } }));
const stops = vi.hoisted(() => ({ active: [] as Array<{ scope: string; targetKey: string }> }));
vi.mock('../../ai/agentStopGate', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../ai/agentStopGate')>()),
  readActiveAgentStops: async () => stops.active,
}));
vi.mock('../../ai/agentRuns', () => ({ stopAgentRun: vi.fn() }));
vi.mock('../../ai/scheduledActionRunner', () => ({ noteScheduledAgentRun: vi.fn(), settleScheduledRun: vi.fn() }));
vi.mock('../../ai/workflowAgentSteps.service', () => ({ noteWorkflowStepAgentRun: vi.fn(), settleWorkflowStep: vi.fn() }));
vi.mock('../../notifications/notificationDispatch', () => ({ dispatchNotification: vi.fn(async () => undefined) }));

import { normalizeAiAgentSettings } from '../../../../shared/api/contracts/ai/agentValidators';
import { startJobWorker, stopJobWorker, wakeJobWorker } from '../jobWorker.service';

const deps = { edgeDbQuery: vi.fn() as never, dataSourcesService: {} as never };
const jobOf = (id: number, job_type = 'agent_task'): Job => ({ id, job_type, user: id, payload_json: JSON.stringify({ taskId: `t${id}`, actorUserId: id }) });

beforeEach(() => { vi.clearAllMocks(); queue.agent = []; queue.other = []; queue.places = 8; });

describe('#203 — the worker runs several background agent tasks at once', () => {
  it('100 tasks finish in all places but the one a stuck run holds, and never more at once than allowed', async () => {
    let atOnce = 0;
    let most = 0;
    run.mockImplementation(async ({ taskId }: { taskId: string }) => {
      atOnce += 1;
      most = Math.max(most, atOnce);
      await (taskId === 't3' ? new Promise(() => undefined) : new Promise((resolve) => setTimeout(resolve, 5)));
      atOnce -= 1;
      return { outcome: 'completed', runId: taskId, text: 'done' };
    });
    queue.agent = Array.from({ length: 100 }, (_, index) => jobOf(index + 1));
    startJobWorker(deps, 1_000_000);
    await vi.waitFor(() => expect(repo.completeJob).toHaveBeenCalledTimes(99), { timeout: 10_000 });
    expect(most).toBe(8);
    // The stuck run is still there: other kinds of jobs go on as well.
    other.mockResolvedValue({ statusCode: 200, body: { ok: true } });
    queue.other = [jobOf(200, 'edge_function')];
    wakeJobWorker();
    await vi.waitFor(() => expect(repo.completeJob).toHaveBeenCalledWith(200, { ok: true }));
    stopJobWorker();
  });

  it('an admin sets the places and the time limit within their range', () => {
    expect(normalizeAiAgentSettings({})).toMatchObject({ backgroundRunsAtOnce: 8, backgroundRunMaxMinutes: 30 });
    expect(normalizeAiAgentSettings({ backgroundRunsAtOnce: 30, backgroundRunMaxMinutes: 240 })).toMatchObject({ backgroundRunsAtOnce: 30, backgroundRunMaxMinutes: 240 });
    for (const bad of [{ backgroundRunsAtOnce: 0 }, { backgroundRunsAtOnce: 31 }, { backgroundRunMaxMinutes: 0 }, { backgroundRunMaxMinutes: 1.5 }]) {
      expect(() => normalizeAiAgentSettings(bad)).toThrow(/whole number between/);
    }
  });
});
