export type CronSlotJobRef = {
  id: number;
  status: string;
};

export type CronSlotEnqueueResolution = {
  keepId: number;
  created: boolean;
  cancelIds: number[];
};

/**
 * After two processes both insert a job for the same scheduled task + cron slot,
 * keep the lowest id and cancel any still-pending duplicates.
 */
export const resolveCronSlotEnqueueRace = (
  ourJobId: number,
  jobsForSlot: readonly CronSlotJobRef[],
): CronSlotEnqueueResolution => {
  if (jobsForSlot.length === 0) {
    return { keepId: ourJobId, created: true, cancelIds: [] };
  }
  const keepId = jobsForSlot.reduce(
    (min, job) => (job.id < min ? job.id : min),
    jobsForSlot[0].id,
  );
  const cancelIds = jobsForSlot
    .filter((job) => job.id !== keepId && job.status === 'pending')
    .map((job) => job.id);
  return { keepId, created: keepId === ourJobId, cancelIds };
};
