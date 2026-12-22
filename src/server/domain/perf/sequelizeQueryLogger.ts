import type { Options } from 'sequelize';
import { recordSequelizeQueryTiming, requestPerfAls } from './requestPerfAls';

const createSequelizeProfilerLogging = (
  source: string,
): Options['logging'] => (
  sql: string,
  timingMs?: number,
) => {
  // Sequelize still times the query when benchmark is on. Skip the record path
  // (SQL normalize + store writes) unless this request is being profiled.
  if (!requestPerfAls.getStore()) return;
  recordSequelizeQueryTiming(source, sql, timingMs);
};

export const appendoSequelizeProfilerOptions = (
  source: string,
): Pick<Options, 'logging' | 'benchmark'> => ({
  logging: createSequelizeProfilerLogging(source),
  // Timings are only stored when a request profile is active; benchmark stays on
  // so that path still receives elapsed milliseconds.
  benchmark: true,
});
