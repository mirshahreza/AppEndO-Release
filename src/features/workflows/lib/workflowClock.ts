const CLOCK_OPTIONS: Intl.DateTimeFormatOptions = {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  fractionalSecondDigits: 3,
  hourCycle: 'h23',
};

/** Time of day with milliseconds, in the user's own time zone and digits. */
export const formatWorkflowClock = (ms: number, locale?: string): string => (
  new Date(ms).toLocaleTimeString(locale, CLOCK_OPTIONS)
);
