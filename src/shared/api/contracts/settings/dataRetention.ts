/** #326 — how many days finished data stays in the operational database. 0 keeps it forever. */
export type DataRetentionSettings = {
  /** Completed and cancelled jobs. */
  jobsDoneDays: number;
  jobsFailedDays: number;
  notificationsReadDays: number;
  notificationsUnreadDays: number;
  /** Archived before they are removed, like the logs. */
  apiCallsDays: number;
  /** Succeeded and cancelled workflow runs, with their tasks. Archived first. */
  workflowsDoneDays: number;
  workflowsFailedDays: number;
};

export const DEFAULT_DATA_RETENTION: DataRetentionSettings = {
  jobsDoneDays: 30,
  jobsFailedDays: 90,
  notificationsReadDays: 90,
  notificationsUnreadDays: 180,
  apiCallsDays: 180,
  workflowsDoneDays: 180,
  workflowsFailedDays: 365,
};

export const DATA_RETENTION_FIELDS = Object.keys(DEFAULT_DATA_RETENTION) as Array<keyof DataRetentionSettings>;

/** Not under 30 days, except forever: call quotas count up to 31 days back, so 60 is the least for the API log. */
export const DATA_RETENTION_DAY_OPTIONS = [30, 60, 90, 180, 365, 730, 0] as const;
const API_CALLS_MIN_DAYS = 60;

export const dataRetentionDayOptions = (field: keyof DataRetentionSettings): number[] => (
  DATA_RETENTION_DAY_OPTIONS.filter((days) => field !== 'apiCallsDays' || days === 0 || days >= API_CALLS_MIN_DAYS)
);

/** A value that is not one of the options falls back to the default: a typing error must not delete data early. */
export const parseDataRetentionSettings = (raw: unknown): DataRetentionSettings => {
  const record = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  const parsed = { ...DEFAULT_DATA_RETENTION };
  for (const field of DATA_RETENTION_FIELDS) {
    const value = record[field];
    if (typeof value === 'number' && dataRetentionDayOptions(field).includes(value)) parsed[field] = value;
  }
  return parsed;
};
