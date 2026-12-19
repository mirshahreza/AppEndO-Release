/** Sequelize / generic-pool checkout timeout. The SQL itself often never started. */
export const isPoolAcquireTimeoutError = (error: unknown): boolean => {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const record = error as { name?: unknown; message?: unknown; parent?: { name?: unknown; message?: unknown } };
  const name = String(record.name ?? record.parent?.name ?? '');
  const message = String(record.message ?? record.parent?.message ?? error);
  if (name === 'TimeoutError' || name === 'SequelizeConnectionAcquireTimeoutError') {
    return true;
  }
  return /operation timeout|resource request timed out|acquire timeout/i.test(message);
};
