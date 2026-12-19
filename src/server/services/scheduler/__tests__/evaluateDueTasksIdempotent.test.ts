import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../domain/jobs/jobRepository', () => ({
  enqueueScheduledCronJob: vi.fn(),
  enqueueServerFunctionJob: vi.fn(),
  findJobByCronSlot: vi.fn(),
  findLastJobForScheduledTask: vi.fn(),
}));

vi.mock('../../../domain/functions/functionRepository', () => ({
  findManagedFunctionById: vi.fn(),
}));

vi.mock('../../../db/schedulerSettingsStore', () => ({
  getSchedulerSettingsFromFile: vi.fn(),
  saveSchedulerSettingsToFile: vi.fn(),
  SchedulerValidationError: class SchedulerValidationError extends Error {},
}));

vi.mock('../cronUtils', async () => {
  const actual = await vi.importActual<typeof import('../cronUtils')>('../cronUtils');
  return {
    ...actual,
    isCronDue: vi.fn(),
    getCatchUpCronSlot: vi.fn(() => null),
    resolveSchedulerTimezone: vi.fn(() => 'UTC'),
  };
});

describe('SchedulerService.evaluateDueTasks idempotent enqueue', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const task = {
    id: 'task-1',
    name: 'Nightly',
    enabled: true,
    functionId: 'fn-1',
    cron: '0 * * * *',
    payload: {},
  };

  async function setup(options: { existingJob: { id: number } | undefined; created: boolean }) {
    const { findManagedFunctionById } = await import('../../../domain/functions/functionRepository');
    const { getSchedulerSettingsFromFile } = await import('../../../db/schedulerSettingsStore');
    const { findJobByCronSlot, enqueueScheduledCronJob } = await import('../../../domain/jobs/jobRepository');
    const { isCronDue } = await import('../cronUtils');
    const { SchedulerService } = await import('../scheduler.service');

    (findManagedFunctionById as ReturnType<typeof vi.fn>).mockResolvedValue({ id: 'fn-1' });
    (getSchedulerSettingsFromFile as ReturnType<typeof vi.fn>).mockReturnValue({
      enabled: true,
      defaultTimezone: 'UTC',
      tickIntervalSec: 30,
      missedRunPolicy: 'skip',
      tasks: [task],
    });
    (isCronDue as ReturnType<typeof vi.fn>).mockReturnValue({ due: true, cronSlot: '2026-12-04T20:00:00.000Z' });
    (findJobByCronSlot as ReturnType<typeof vi.fn>).mockResolvedValue(options.existingJob);
    (enqueueScheduledCronJob as ReturnType<typeof vi.fn>).mockResolvedValue({
      jobId: options.existingJob?.id ?? 99,
      created: options.created,
    });

    return { service: new SchedulerService({ settingsPath: '/tmp/settings.json' }), enqueueScheduledCronJob, findJobByCronSlot };
  }

  it('does not enqueue when a job for the cron slot already exists (including completed)', async () => {
    const { service, enqueueScheduledCronJob } = await setup({
      existingJob: { id: 5 },
      created: false,
    });
    await service.evaluateDueTasks(new Date('2026-12-04T20:00:10.000Z'));
    expect(enqueueScheduledCronJob).not.toHaveBeenCalled();
  });

  it('enqueues once when the slot is free', async () => {
    const { service, enqueueScheduledCronJob } = await setup({
      existingJob: undefined,
      created: true,
    });
    await service.evaluateDueTasks(new Date('2026-12-04T20:00:10.000Z'));
    expect(enqueueScheduledCronJob).toHaveBeenCalledTimes(1);
    expect(enqueueScheduledCronJob).toHaveBeenCalledWith(
      expect.objectContaining({
        scheduledTaskId: 'task-1',
        cronSlot: '2026-12-04T20:00:00.000Z',
        functionId: 'fn-1',
      }),
    );
  });

  it('treats a lost enqueue race as already claimed and does not throw', async () => {
    const { service, enqueueScheduledCronJob } = await setup({
      existingJob: undefined,
      created: false,
    });
    await service.evaluateDueTasks(new Date('2026-12-04T20:00:10.000Z'));
    expect(enqueueScheduledCronJob).toHaveBeenCalledTimes(1);
  });
});
