import { CronExpressionParser } from 'cron-parser';
import { parseCronIterator } from './cronSchedule';

/**
 * #203 — times of a 5-field cron whose day-of-month and month fields are read in a calendar. In
 * `jalali`, `0 9 5 * *` is 9:00 on the 5th of each Persian month, and `L` is that month's last day.
 * The hour, the minute, the weekday and the time zone mean what they always do.
 */
export type CronCalendar = 'gregorian' | 'jalali';
export type CalendarCron = { cron: string; timeZone: string; calendar?: CronCalendar | null };

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** Longer than the wait for a 30 Esfand, which only a leap year has. */
const MAX_DAYS = 3_700;

const jalaliFormat = new Intl.DateTimeFormat('en-US-u-ca-persian', { timeZone: 'UTC', month: 'numeric', day: 'numeric' });
const jalaliDate = (dayStart: number): { month: number; day: number } => {
  const parts = jalaliFormat.formatToParts(dayStart + 12 * HOUR_MS);
  const read = (type: 'month' | 'day') => Number(parts.find((part) => part.type === type)?.value);
  return { month: read('month'), day: read('day') };
};

/** True when a day or a month is named, so that the calendar changes the times. */
export const cronNamesDate = (cron: string): boolean => {
  const [, , day = '*', month = '*'] = cron.trim().split(/\s+/);
  return [day, month].some((field) => field !== '*' && field !== '?');
};

const parseJalali = (cron: string) => {
  const fields = cron.trim().split(/\s+/);
  if (fields.length !== 5) throw new Error('Cron must have exactly 5 fields.');
  const [minute, hour, day, month, weekday] = fields as [string, string, string, string, string];
  if (!/^[\d*?,/L-]+$/i.test(day) || !/^[\d*,/-]+$/.test(month) || /#|\dL/i.test(weekday)) {
    throw new Error('With the Persian calendar, give months as 1 to 12 and days as 1 to 31 or L.');
  }
  // Each field alone: together, 31 2 would be refused, though Ordibehesht has 31 days.
  CronExpressionParser.parse(`${minute} ${hour} * * *`);
  const days = CronExpressionParser.parse(`0 0 ${day} 1 *`).fields.dayOfMonth.values.map(String);
  const months = CronExpressionParser.parse(`0 0 1 ${month} *`).fields.month.values.map(Number);
  const weekdays = CronExpressionParser.parse(`0 0 * * ${weekday}`).fields.dayOfWeek.values.map((value) => Number(value) % 7);
  const anyDay = day === '*' || day === '?';
  const anyWeekday = weekday === '*' || weekday === '?';
  return {
    time: `${minute} ${hour}`,
    fits: (dayStart: number): boolean => {
      const date = jalaliDate(dayStart);
      if (!months.includes(date.month)) return false;
      const dayFits = days.includes(String(date.day)) || (days.includes('L') && jalaliDate(dayStart + DAY_MS).day === 1);
      const weekdayFits = weekdays.includes(new Date(dayStart).getUTCDay());
      // As in cron: with both a day and a weekday, either is enough.
      return anyDay || anyWeekday ? (anyDay || dayFits) && (anyWeekday || weekdayFits) : dayFits || weekdayFits;
    },
  };
};

/** The times on one local date, given as that date's midnight in UTC. */
const timesOn = (dayStart: number, time: string, timeZone: string): Date[] => {
  const date = new Date(dayStart);
  // No zone is more than 14 hours ahead of UTC or 12 behind.
  const iterator = parseCronIterator(`${time} ${date.getUTCDate()} ${date.getUTCMonth() + 1} *`, { tz: timeZone, currentDate: new Date(dayStart - 15 * HOUR_MS) });
  const times: Date[] = [];
  for (let at = iterator.next().toDate(); at.getTime() < dayStart + 38 * HOUR_MS; at = iterator.next().toDate()) times.push(at);
  return times;
};

const utcMidnight = (at: Date): number => Math.floor(at.getTime() / DAY_MS) * DAY_MS;

/** The next times after `from`; fewer than `count` when they are years away. Throws when there is none. */
export const nextCronTimes = ({ cron, timeZone, calendar }: CalendarCron, count: number, from: Date): Date[] => {
  if (calendar !== 'jalali') {
    const iterator = parseCronIterator(cron, { tz: timeZone, currentDate: from });
    return Array.from({ length: count }, () => iterator.next().toDate());
  }
  const { time, fits } = parseJalali(cron);
  const times: Date[] = [];
  const first = utcMidnight(from) - DAY_MS;
  for (let index = 0; index < MAX_DAYS && times.length < count; index += 1) {
    const dayStart = first + index * DAY_MS;
    if (fits(dayStart)) times.push(...timesOn(dayStart, time, timeZone).filter((at) => at > from));
  }
  if (times.length === 0) throw new Error('No Persian month has this day.');
  return times.slice(0, count);
};

/** The latest time that is not after `at`. */
export const latestCronTime = ({ cron, timeZone, calendar }: CalendarCron, at: Date): Date => {
  if (calendar !== 'jalali') return parseCronIterator(cron, { tz: timeZone, currentDate: new Date(at.getTime() + 1) }).prev().toDate();
  const { time, fits } = parseJalali(cron);
  const last = utcMidnight(at) + DAY_MS;
  for (let index = 0; index < MAX_DAYS; index += 1) {
    const dayStart = last - index * DAY_MS;
    const found = fits(dayStart) ? timesOn(dayStart, time, timeZone).filter((value) => value <= at).at(-1) : undefined;
    if (found) return found;
  }
  throw new Error('No Persian month has this day.');
};
