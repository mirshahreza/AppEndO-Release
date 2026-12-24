import { describe, expect, it } from 'vitest';
import { cronNamesDate, latestCronTime, nextCronTimes } from '../cronCalendar';

const timeZone = 'Asia/Tehran';
const next = (cron: string, count: number, from: string) => nextCronTimes({ cron, timeZone, calendar: 'jalali' }, count, new Date(from)).map((at) => at.toISOString());

/** #203 — "the 5th of every month" of a Persian user is a day of the Persian month. */
describe('a cron in the Persian calendar', () => {
  it('runs on that day of each Persian month', () => {
    // 1 Farvardin 1405 is 2026-03-21.
    expect(next('0 9 5 * *', 3, '2026-03-21T00:00:00Z')).toEqual(['2026-03-25T05:30:00.000Z', '2026-04-25T05:30:00.000Z', '2026-05-26T05:30:00.000Z']);
    expect(next('30 8 1 1 *', 2, '2026-01-01T00:00:00Z')).toEqual(['2026-03-21T05:00:00.000Z', '2027-03-21T05:00:00.000Z']);
  });

  it('knows the length of a month', () => {
    expect(next('0 9 31 2 *', 1, '2026-01-01T00:00:00Z')).toEqual(['2026-05-21T05:30:00.000Z']);
    // Shahrivar has 31 days, Mehr 30, Esfand 1405 has 29.
    expect(next('0 9 L 6,7,12 *', 3, '2026-08-01T00:00:00Z')).toEqual(['2026-09-22T05:30:00.000Z', '2026-10-22T05:30:00.000Z', '2027-03-20T05:30:00.000Z']);
    // 30 Esfand: only in a leap year, 1408.
    expect(next('0 9 30 12 *', 1, '2026-01-01T00:00:00Z')).toEqual(['2030-03-20T05:30:00.000Z']);
    expect(() => next('0 9 31 8 *', 1, '2026-01-01T00:00:00Z')).toThrow('No Persian month');
  });

  it('takes the day on the user\'s own clock, and several times of a day', () => {
    // 00:30 on 5 Farvardin in Tehran is still the day before in UTC.
    expect(next('30 0,23 5 1 *', 2, '2026-03-01T00:00:00Z')).toEqual(['2026-03-24T21:00:00.000Z', '2026-03-25T20:00:00.000Z']);
    expect(next('30 0,23 5 1 *', 1, '2026-03-24T21:00:00Z')).toEqual(['2026-03-25T20:00:00.000Z']);
  });

  it('reads weekdays as cron does: with a day, either is enough', () => {
    expect(next('0 9 1 1 6', 2, '2026-03-20T00:00:00Z')).toEqual(['2026-03-21T05:30:00.000Z', '2026-03-28T05:30:00.000Z']);
    expect(next('0 9 1 * 0', 2, '2026-03-20T00:00:00Z')).toEqual(['2026-03-21T05:30:00.000Z', '2026-03-22T05:30:00.000Z']);
  });

  it('finds the latest time that has come', () => {
    const latest = (at: string) => latestCronTime({ cron: '0 9 5 * *', timeZone, calendar: 'jalali' }, new Date(at)).toISOString();
    expect(latest('2026-05-01T00:00:00Z')).toBe('2026-04-25T05:30:00.000Z');
    expect(latest('2026-04-25T05:30:00Z')).toBe('2026-04-25T05:30:00.000Z');
    expect(latest('2026-04-25T05:29:59Z')).toBe('2026-03-25T05:30:00.000Z');
  });

  it('refuses what it cannot read', () => {
    for (const cron of ['0 9 5 *', '0 9 5 JAN *', '0 9 40 * *', '0 9 5 13 *', '61 9 5 * *', '0 9 * * 5L']) {
      expect(() => next(cron, 1, '2026-01-01T00:00:00Z')).toThrow();
    }
  });
});

it('without it, months stay Gregorian', () => {
  expect(nextCronTimes({ cron: '0 9 5 * *', timeZone }, 1, new Date('2026-03-21T00:00:00Z'))[0]!.toISOString()).toBe('2026-04-05T05:30:00.000Z');
  expect(cronNamesDate('0 9 5 * *')).toBe(true);
  expect(cronNamesDate('0 9 * * 6')).toBe(false);
});
