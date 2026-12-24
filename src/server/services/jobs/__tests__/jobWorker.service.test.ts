import { describe, expect, it, vi, beforeEach } from 'vitest';

// No culture kept for anyone: the application's default.
vi.mock('../../../domain/attributes/valueRepository', () => ({ listUserAttributeRows: async () => [], upsertUserAttributeValue: vi.fn() }));
vi.mock('../../../domain/jobs/jobRepository', () => ({
  claimNextAgentTaskJob: vi.fn(),
  claimNextPendingJob: vi.fn(),
  completeJob: vi.fn(async () => {}),
  failJob: vi.fn(async () => {}),
  isJobCancelRequested: vi.fn(async () => false),
  markJobCancelled: vi.fn(async () => {}),
  noteJobAgentRun: vi.fn(async () => {}),
  parseAgentTaskJobPayload: vi.fn(),
  parseServerFunctionJobPayload: vi.fn(),
  updateJobProgress: vi.fn(async () => {}),
}));

vi.mock('../../../../core/ai/AiManager', () => ({ aiManager: { getSettings: () => null } }));

vi.mock('../jobServerFunctionExecutor', () => ({
  executeManagedFunctionForJob: vi.fn(async () => ({ statusCode: 200, body: { ok: true } })),
}));

vi.mock('../agentTaskJobExecutor', () => ({
  executeAgentTaskForJob: vi.fn(async () => ({ outcome: 'completed', runId: 'r1', text: 'done', taskId: 't1', attemptId: 'a1', modelId: 'm', iterationCount: 1 })),
}));

vi.mock('../../../domain/ai/chatHistoryRepository', () => ({
  findChatSessionForUser: vi.fn(),
  updateChatSession: vi.fn(async () => ({})),
}));

const stops = vi.hoisted(() => ({ active: [] as Array<{ scope: string; targetKey: string }> }));
vi.mock('../../ai/agentStopGate', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../ai/agentStopGate')>()),
  readActiveAgentStops: async () => stops.active,
}));
const stopAgentRun = vi.hoisted(() => vi.fn(async () => 'stopped'));
vi.mock('../../ai/agentRuns', () => ({ stopAgentRun }));
const scheduled = vi.hoisted(() => ({ noteScheduledAgentRun: vi.fn(async () => undefined), settleScheduledRun: vi.fn(async () => 'settled') }));
vi.mock('../../ai/scheduledActionRunner', () => scheduled);
const steps = vi.hoisted(() => ({ noteWorkflowStepAgentRun: vi.fn(async () => undefined), settleWorkflowStep: vi.fn(async () => undefined) }));
vi.mock('../../ai/workflowAgentSteps.service', () => steps);

vi.mock('../../notifications/notificationDispatch', () => ({
  dispatchNotification: vi.fn(async () => undefined),
}));

describe('V5 P11 § V5-21 — jobWorker.service dispatch (agent_task alongside pre-existing edge_function)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const baseJob = {
    id: 1,
    status: 'running' as const,
    progress: 5,
    progress_message: null,
    payload_json: '{}',
    result_json: null,
    error_message: null,
    cancel_requested: 0,
    attempt_count: 1,
    max_attempts: 3,
    queued_at: null,
    started_at: null,
    finished_at: null,
    created_at: '',
    created_by: null,
    updated_at: '',
    updated_by: null,
  };

  it('dispatches job_type "agent_task" to executeAgentTaskForJob and completes the job', async () => {
    const { claimNextAgentTaskJob, completeJob, parseAgentTaskJobPayload } = await import('../../../domain/jobs/jobRepository');
    const { executeAgentTaskForJob } = await import('../agentTaskJobExecutor');
    const { executeManagedFunctionForJob } = await import('../jobServerFunctionExecutor');
    const { startJobWorker, stopJobWorker } = await import('../jobWorker.service');

    (claimNextAgentTaskJob as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ ...baseJob, job_type: 'agent_task' });
    (parseAgentTaskJobPayload as ReturnType<typeof vi.fn>).mockReturnValueOnce({
      taskId: 't1', attemptId: 'a1', actorUserId: 1, mode: 'agent', messages: [], executionProfile: 'agent_implement',
    });

    startJobWorker({ edgeDbQuery: vi.fn() as never, dataSourcesService: {} as never }, 1_000_000);
    await new Promise((resolve) => setTimeout(resolve, 10));
    stopJobWorker();

    expect(executeAgentTaskForJob).toHaveBeenCalledTimes(1);
    expect(executeManagedFunctionForJob).not.toHaveBeenCalled();
    expect(completeJob).toHaveBeenCalledWith(1, expect.objectContaining({ taskId: 't1' }));
  });

  it('hands the answer of a workflow step to its workflow and does not notify the user', async () => {
    const { claimNextAgentTaskJob, parseAgentTaskJobPayload } = await import('../../../domain/jobs/jobRepository');
    const { executeAgentTaskForJob } = await import('../agentTaskJobExecutor');
    const { dispatchNotification } = await import('../../notifications/notificationDispatch');
    const { startJobWorker, stopJobWorker } = await import('../jobWorker.service');
    const envelope = { taskId: 's1', attemptId: 'a1', actorUserId: 1, mode: 'agent', messages: [], executionProfile: 'agent_implement', workflowStep: { subjectId: 'wf:x' } };
    const runJob = async () => {
      (claimNextAgentTaskJob as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ ...baseJob, job_type: 'agent_task' });
      (parseAgentTaskJobPayload as ReturnType<typeof vi.fn>).mockReturnValueOnce(envelope);
      startJobWorker({ edgeDbQuery: vi.fn() as never, dataSourcesService: {} as never }, 1_000_000);
      await new Promise((resolve) => setTimeout(resolve, 10));
      stopJobWorker();
    };
    await runJob();
    expect(steps.settleWorkflowStep).toHaveBeenLastCalledWith('s1', { status: 'completed', text: 'done' });
    const { AgentRunNotDoneError } = await import('../backgroundRunOutcome');
    (executeAgentTaskForJob as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new AgentRunNotDoneError('nothing_ran', 'I did it.'));
    await runJob();
    expect(steps.settleWorkflowStep).toHaveBeenLastCalledWith('s1', { status: 'failed', error: expect.stringContaining('without doing its work'), reason: 'nothing_ran' });
    (executeAgentTaskForJob as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('model down'));
    await runJob();
    expect(steps.settleWorkflowStep).toHaveBeenLastCalledWith('s1', { status: 'failed', error: 'model down' });
    expect(dispatchNotification).not.toHaveBeenCalled();
  });

  it('never announces a task that changed nothing, or was not done, as done', async () => {
    const { claimNextAgentTaskJob, parseAgentTaskJobPayload } = await import('../../../domain/jobs/jobRepository');
    const { executeAgentTaskForJob } = await import('../agentTaskJobExecutor');
    const { AgentRunNotDoneError } = await import('../backgroundRunOutcome');
    const { dispatchNotification } = await import('../../notifications/notificationDispatch');
    const { startJobWorker, stopJobWorker } = await import('../jobWorker.service');
    const told = async () => {
      (claimNextAgentTaskJob as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ ...baseJob, job_type: 'agent_task' });
      (parseAgentTaskJobPayload as ReturnType<typeof vi.fn>).mockReturnValueOnce({ taskId: 't9', attemptId: 'a', actorUserId: 1, mode: 'agent', messages: [], executionProfile: 'agent_implement', title: 'Save the note' });
      startJobWorker({ edgeDbQuery: vi.fn() as never, dataSourcesService: {} as never }, 1_000_000);
      await vi.waitFor(() => expect(dispatchNotification).toHaveBeenCalled());
      stopJobWorker();
      const [sent] = (dispatchNotification as ReturnType<typeof vi.fn>).mock.calls.at(-1)!;
      (dispatchNotification as ReturnType<typeof vi.fn>).mockClear();
      return sent as { title: string; body: string; severity: string };
    };
    (executeAgentTaskForJob as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ outcome: 'completed', runId: 'r', text: 'I saved it.', note: 'no_change' });
    const unchanged = await told();
    expect(unchanged.title).not.toBe('Save the note');
    expect(unchanged.title).toContain('Save the note');
    (executeAgentTaskForJob as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new AgentRunNotDoneError('nothing_ran', 'I saved it.'));
    const undone = await told();
    expect(undone).toMatchObject({ severity: 'error' });
    expect(undone.body).not.toContain('I saved it.');
  });

  it('still dispatches job_type "edge_function" to the pre-existing executor — zero regression to the original job kind', async () => {
    const { claimNextPendingJob, completeJob, parseServerFunctionJobPayload } = await import('../../../domain/jobs/jobRepository');
    const { executeManagedFunctionForJob } = await import('../jobServerFunctionExecutor');
    const { executeAgentTaskForJob } = await import('../agentTaskJobExecutor');
    const { startJobWorker, stopJobWorker } = await import('../jobWorker.service');

    (claimNextPendingJob as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ ...baseJob, job_type: 'edge_function' });
    (parseServerFunctionJobPayload as ReturnType<typeof vi.fn>).mockReturnValueOnce({
      functionId: 'fn-1', userPayload: {}, metadata: {},
    });

    startJobWorker({ edgeDbQuery: vi.fn() as never, dataSourcesService: {} as never }, 1_000_000);
    await new Promise((resolve) => setTimeout(resolve, 10));
    stopJobWorker();

    expect(executeManagedFunctionForJob).toHaveBeenCalledTimes(1);
    expect(executeAgentTaskForJob).not.toHaveBeenCalled();
    expect(completeJob).toHaveBeenCalledWith(1, { ok: true });
  });

  it('fails an unrecognized job_type with a clear error, same as before this phase', async () => {
    const { claimNextPendingJob, failJob } = await import('../../../domain/jobs/jobRepository');
    const { startJobWorker, stopJobWorker } = await import('../jobWorker.service');

    (claimNextPendingJob as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ ...baseJob, job_type: 'something_else' });

    startJobWorker({ edgeDbQuery: vi.fn() as never, dataSourcesService: {} as never }, 1_000_000);
    await new Promise((resolve) => setTimeout(resolve, 10));
    stopJobWorker();

    expect(failJob).toHaveBeenCalledWith(1, expect.stringContaining('Unsupported job type'));
  });

  describe('p-102 — completion write-back + notification', () => {
    it('on success with a sessionId, appends the result to the chat session and notifies the user', async () => {
      const { claimNextAgentTaskJob, parseAgentTaskJobPayload } = await import('../../../domain/jobs/jobRepository');
      const { findChatSessionForUser, updateChatSession } = await import('../../../domain/ai/chatHistoryRepository');
      const { dispatchNotification } = await import('../../notifications/notificationDispatch');
      const { startJobWorker, stopJobWorker } = await import('../jobWorker.service');

      (claimNextAgentTaskJob as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ ...baseJob, job_type: 'agent_task' });
      (parseAgentTaskJobPayload as ReturnType<typeof vi.fn>).mockReturnValueOnce({
        taskId: 't1', attemptId: 'a1', actorUserId: 7, sessionId: 99, title: 'My task',
        mode: 'agent', messages: [], executionProfile: 'agent_implement',
      });
      (findChatSessionForUser as ReturnType<typeof vi.fn>).mockResolvedValueOnce({
        id: 99, messages: [{ role: 'user', content: 'do the thing' }],
      });

      startJobWorker({ edgeDbQuery: vi.fn() as never, dataSourcesService: {} as never }, 1_000_000);
      await new Promise((resolve) => setTimeout(resolve, 10));
      stopJobWorker();

      expect(findChatSessionForUser).toHaveBeenCalledWith(99, 7);
      expect(updateChatSession).toHaveBeenCalledWith(expect.objectContaining({
        sessionId: 99,
        userId: 7,
        messages: [
          { role: 'user', content: 'do the thing' },
          { role: 'assistant', content: 'done' },
        ],
      }));
      expect(dispatchNotification).toHaveBeenCalledWith(expect.objectContaining({
        userId: 7,
        title: 'My task',
        body: 'done',
        severity: 'info',
        eventType: 'agent_task',
      }));
    });

    it('without a sessionId, skips the write-back but still notifies the user', async () => {
      const { claimNextAgentTaskJob, parseAgentTaskJobPayload } = await import('../../../domain/jobs/jobRepository');
      const { findChatSessionForUser } = await import('../../../domain/ai/chatHistoryRepository');
      const { dispatchNotification } = await import('../../notifications/notificationDispatch');
      const { startJobWorker, stopJobWorker } = await import('../jobWorker.service');

      (claimNextAgentTaskJob as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ ...baseJob, job_type: 'agent_task' });
      (parseAgentTaskJobPayload as ReturnType<typeof vi.fn>).mockReturnValueOnce({
        taskId: 't1', attemptId: 'a1', actorUserId: 7, mode: 'agent', messages: [], executionProfile: 'agent_implement',
      });

      startJobWorker({ edgeDbQuery: vi.fn() as never, dataSourcesService: {} as never }, 1_000_000);
      await new Promise((resolve) => setTimeout(resolve, 10));
      stopJobWorker();

      expect(findChatSessionForUser).not.toHaveBeenCalled();
      expect(dispatchNotification).toHaveBeenCalledWith(expect.objectContaining({ severity: 'info' }));
    });

    const runWaitingJob = async (cancelRequested: boolean) => {
      const { claimNextAgentTaskJob, isJobCancelRequested, parseAgentTaskJobPayload } = await import('../../../domain/jobs/jobRepository');
      const { executeAgentTaskForJob } = await import('../agentTaskJobExecutor');
      const { startJobWorker, stopJobWorker } = await import('../jobWorker.service');
      (claimNextAgentTaskJob as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ ...baseJob, job_type: 'agent_task' });
      (parseAgentTaskJobPayload as ReturnType<typeof vi.fn>).mockReturnValueOnce({
        taskId: 't1', attemptId: 'a1', actorUserId: 7, sessionId: 99, title: 'My task', mode: 'agent', messages: [], executionProfile: 'agent_implement',
      });
      (executeAgentTaskForJob as ReturnType<typeof vi.fn>).mockImplementationOnce(async () => {
        (isJobCancelRequested as ReturnType<typeof vi.fn>).mockResolvedValueOnce(cancelRequested);
        return { outcome: 'waiting_approval', runId: 'r1', text: '', taskId: 't1', attemptId: 'a1', modelId: 'm', iterationCount: 1 };
      });
      startJobWorker({ edgeDbQuery: vi.fn() as never, dataSourcesService: {} as never }, 1_000_000);
      await new Promise((resolve) => setTimeout(resolve, 20));
      stopJobWorker();
    };

    it('#243 — a task that waits for approval says so and writes no answer into the chat', async () => {
      const { completeJob } = await import('../../../domain/jobs/jobRepository');
      const { updateChatSession } = await import('../../../domain/ai/chatHistoryRepository');
      const { dispatchNotification } = await import('../../notifications/notificationDispatch');
      await runWaitingJob(false);
      expect(completeJob).toHaveBeenCalledWith(1, expect.objectContaining({ outcome: 'waiting_approval', runId: 'r1' }));
      expect(updateChatSession).not.toHaveBeenCalled();
      expect(dispatchNotification).toHaveBeenCalledTimes(1);
      expect(dispatchNotification).toHaveBeenCalledWith(expect.objectContaining({
        userId: 7, title: 'Needs your approval: My task', severity: 'warning',
      }));
      expect(stopAgentRun).not.toHaveBeenCalled();
    });

    it('#243 — a task cancelled while it stopped for approval does not stay waiting', async () => {
      const { markJobCancelled } = await import('../../../domain/jobs/jobRepository');
      const { dispatchNotification } = await import('../../notifications/notificationDispatch');
      await runWaitingJob(true);
      expect(stopAgentRun).toHaveBeenCalledWith('r1', 7);
      expect(markJobCancelled).toHaveBeenCalledWith(1);
      expect(dispatchNotification).not.toHaveBeenCalled();
    });

    it('#203 — a task the user stopped while it ran ends without a failure message', async () => {
      const jobsRepo = await import('../../../domain/jobs/jobRepository');
      const { dispatchNotification } = await import('../../notifications/notificationDispatch');
      const { executeAgentTaskForJob } = await import('../agentTaskJobExecutor');
      const { startJobWorker, stopJobWorker } = await import('../jobWorker.service');
      vi.mocked(jobsRepo.claimNextAgentTaskJob).mockResolvedValueOnce({ ...baseJob, job_type: 'agent_task' } as never);
      vi.mocked(jobsRepo.parseAgentTaskJobPayload).mockReturnValueOnce({
        taskId: 't1', attemptId: 'a1', actorUserId: 7, mode: 'agent', messages: [], executionProfile: 'agent_implement',
      } as never);
      vi.mocked(executeAgentTaskForJob).mockImplementationOnce(async () => {
        vi.mocked(jobsRepo.isJobCancelRequested).mockResolvedValueOnce(true);
        throw new Error('aborted');
      });
      startJobWorker({ edgeDbQuery: vi.fn() as never, dataSourcesService: {} as never }, 1_000_000);
      await new Promise((resolve) => setTimeout(resolve, 20));
      stopJobWorker();
      expect(jobsRepo.markJobCancelled).toHaveBeenCalledWith(1);
      expect(dispatchNotification).not.toHaveBeenCalled();
    });

    it('on failure, notifies the user with an error severity and skips the session write-back', async () => {
      const { claimNextAgentTaskJob, parseAgentTaskJobPayload, failJob } = await import('../../../domain/jobs/jobRepository');
      const { findChatSessionForUser } = await import('../../../domain/ai/chatHistoryRepository');
      const { dispatchNotification } = await import('../../notifications/notificationDispatch');
      const { executeAgentTaskForJob } = await import('../agentTaskJobExecutor');
      const { startJobWorker, stopJobWorker } = await import('../jobWorker.service');

      (claimNextAgentTaskJob as ReturnType<typeof vi.fn>).mockResolvedValueOnce({ ...baseJob, job_type: 'agent_task' });
      (parseAgentTaskJobPayload as ReturnType<typeof vi.fn>).mockReturnValueOnce({
        taskId: 't1', attemptId: 'a1', actorUserId: 7, sessionId: 99, mode: 'agent', messages: [], executionProfile: 'agent_implement',
      });
      (executeAgentTaskForJob as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('boom'));

      startJobWorker({ edgeDbQuery: vi.fn() as never, dataSourcesService: {} as never }, 1_000_000);
      await new Promise((resolve) => setTimeout(resolve, 10));
      stopJobWorker();

      expect(failJob).toHaveBeenCalledWith(1, 'boom');
      expect(findChatSessionForUser).not.toHaveBeenCalled();
      expect(dispatchNotification).toHaveBeenCalledWith(expect.objectContaining({
        userId: 7,
        severity: 'error',
        body: 'boom',
        eventType: 'agent_task',
      }));
    });
  });

  it('#203 — a run past its time limit is told in the user\'s words, and planned work does not try it again', async () => {
    const { claimNextAgentTaskJob, parseAgentTaskJobPayload } = await import('../../../domain/jobs/jobRepository');
    const { dispatchNotification } = await import('../../notifications/notificationDispatch');
    const { executeAgentTaskForJob } = await import('../agentTaskJobExecutor');
    const { AgentRunTimeoutError } = await import('../agentRunLimits');
    const { AgentStoppedError } = await import('../../ai/agentStopGate');
    const { startJobWorker, stopJobWorker } = await import('../jobWorker.service');
    const envelope = { taskId: 't1', attemptId: 'a1', actorUserId: 7, mode: 'agent', messages: [], executionProfile: 'agent_implement' };
    for (const over of [{}, { scheduled: { actionId: 'x', timeZone: 'UTC' } }, { workflowStep: { subjectId: 'wf:x' } }]) {
      vi.mocked(claimNextAgentTaskJob).mockResolvedValueOnce({ ...baseJob, job_type: 'agent_task' } as never);
      vi.mocked(parseAgentTaskJobPayload).mockReturnValueOnce({ ...envelope, ...over } as never);
      vi.mocked(executeAgentTaskForJob).mockRejectedValueOnce(new AgentRunTimeoutError(30));
      startJobWorker({ edgeDbQuery: vi.fn() as never, dataSourcesService: {} as never }, 1_000_000);
      await new Promise((resolve) => setTimeout(resolve, 20));
      stopJobWorker();
    }
    expect(dispatchNotification).toHaveBeenCalledTimes(1);
    expect(dispatchNotification).toHaveBeenCalledWith(expect.objectContaining({ body: 'It took too long and was ended. Some of it may already be done.' }));
    expect(scheduled.settleScheduledRun).toHaveBeenCalledWith('t1', expect.objectContaining({ status: 'failed', reason: 'timeout' }));
    expect(steps.settleWorkflowStep).toHaveBeenCalledWith('t1', expect.objectContaining({ status: 'failed', reason: 'timeout' }));

    // The same when an admin stopped the assistant while it ran.
    vi.mocked(claimNextAgentTaskJob).mockResolvedValueOnce({ ...baseJob, job_type: 'agent_task' } as never);
    vi.mocked(parseAgentTaskJobPayload).mockReturnValueOnce({ ...envelope, scheduled: { actionId: 'x', timeZone: 'UTC' } } as never);
    vi.mocked(executeAgentTaskForJob).mockRejectedValueOnce(new AgentStoppedError());
    startJobWorker({ edgeDbQuery: vi.fn() as never, dataSourcesService: {} as never }, 1_000_000);
    await new Promise((resolve) => setTimeout(resolve, 20));
    stopJobWorker();
    expect(scheduled.settleScheduledRun).toHaveBeenLastCalledWith('t1', expect.objectContaining({ status: 'failed', reason: 'admin_stopped' }));
  });

  it('#203 — an emergency stop keeps agent tasks in the queue; other jobs go on', async () => {
    const { claimNextAgentTaskJob, claimNextPendingJob } = await import('../../../domain/jobs/jobRepository');
    const { startJobWorker, stopJobWorker } = await import('../jobWorker.service');
    const tick = async () => {
      startJobWorker({ edgeDbQuery: vi.fn() as never, dataSourcesService: {} as never }, 1_000_000);
      await new Promise((resolve) => setTimeout(resolve, 20));
      stopJobWorker();
    };
    try {
      stops.active = [{ scope: 'all', targetKey: '' }];
      await tick();
      expect(claimNextAgentTaskJob).not.toHaveBeenCalled();
      expect(claimNextPendingJob).toHaveBeenCalled();
      stops.active = [{ scope: 'user', targetKey: '9' }, { scope: 'package', targetKey: 'shop-demo' }];
      await tick();
      expect(claimNextAgentTaskJob).toHaveBeenCalledWith([9]);
    } finally {
      stops.active = [];
    }
  });
});
