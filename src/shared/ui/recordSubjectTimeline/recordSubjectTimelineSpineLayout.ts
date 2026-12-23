import type { CultureCalendarId } from '../../api/contracts/systemExtensions/types';

export type RecordSubjectTimelineDirection = 'newestFirst' | 'oldestFirst';

const YEAR_CALENDAR: Partial<Record<CultureCalendarId, string>> = {
  jalali: 'persian',
  hijri: 'islamic-umalqura',
  hebrew: 'hebrew',
};

/** Year of the event in the calendar the culture shows its dates in. */
export function parseRecordSubjectTimelineYear(occurredAt: string, calendar: CultureCalendarId = 'gregorian'): number | null {
  const ms = Date.parse(occurredAt);
  if (!Number.isFinite(ms)) {
    return null;
  }
  const intlCalendar = YEAR_CALENDAR[calendar];
  if (!intlCalendar) {
    return new Date(ms).getUTCFullYear();
  }
  const year = new Intl.DateTimeFormat(`en-u-ca-${intlCalendar}`, { year: 'numeric', timeZone: 'UTC' })
    .formatToParts(ms)
    .find((part) => part.type === 'year');
  return year ? Number(year.value) : null;
}

export type RecordSubjectTimelineSpineRow<TEvent extends { occurredAt: string }> =
  | { kind: 'year'; year: number; key: string }
  | { kind: 'event'; event: TEvent; eventIndex: number };

export function orderRecordSubjectTimelineEvents<TEvent extends { occurredAt: string }>(
  events: TEvent[],
  direction: RecordSubjectTimelineDirection,
): TEvent[] {
  const sorted = [...events].sort(
    (left, right) => new Date(left.occurredAt).getTime() - new Date(right.occurredAt).getTime(),
  );
  return direction === 'newestFirst' ? sorted.reverse() : sorted;
}

function resolveRecordSubjectTimelineYearDividerYears(
  events: ReadonlyArray<Pick<{ occurredAt: string }, 'occurredAt'>>,
  calendar: CultureCalendarId | undefined,
): number[] {
  const years: number[] = [];
  let lastYear: number | null = null;

  events.forEach((event) => {
    const year = parseRecordSubjectTimelineYear(event.occurredAt, calendar);
    if (year === null) {
      return;
    }
    if (lastYear === null || year !== lastYear) {
      years.push(year);
      lastYear = year;
    }
  });

  return years;
}

function assertRecordSubjectTimelineYearDividerOrder(
  years: readonly number[],
  direction: RecordSubjectTimelineDirection,
): void {
  for (let index = 1; index < years.length; index += 1) {
    const previous = years[index - 1]!;
    const current = years[index]!;
    if (direction === 'newestFirst' && current > previous) {
      throw new Error('Timeline year dividers must decrease top-to-bottom when newest is first.');
    }
    if (direction === 'oldestFirst' && current < previous) {
      throw new Error('Timeline year dividers must increase top-to-bottom when oldest is first.');
    }
  }
}

export type BuildRecordSubjectTimelineSpineRowsOptions = {
  /** When true, `events` are already in on-screen order (parent handles direction toggles). */
  preserveEventOrder?: boolean;
  /** Calendar of the year dividers. Default Gregorian. */
  calendar?: CultureCalendarId;
};

/** Year divider rows + event rows in on-screen timeline order. */
export function buildRecordSubjectTimelineSpineRows<TEvent extends { occurredAt: string }>(
  events: ReadonlyArray<TEvent>,
  direction: RecordSubjectTimelineDirection,
  options?: BuildRecordSubjectTimelineSpineRowsOptions,
): RecordSubjectTimelineSpineRow<TEvent>[] {
  const calendar = options?.calendar;
  const ordered = options?.preserveEventOrder
    ? [...events]
    : orderRecordSubjectTimelineEvents([...events], direction);
  const dividerYears = resolveRecordSubjectTimelineYearDividerYears(ordered, calendar);
  assertRecordSubjectTimelineYearDividerOrder(dividerYears, direction);

  const rows: RecordSubjectTimelineSpineRow<TEvent>[] = [];
  let lastYear: number | null = null;
  let dividerSequence = 0;

  ordered.forEach((event, eventIndex) => {
    const year = parseRecordSubjectTimelineYear(event.occurredAt, calendar);
    if (year !== null && (lastYear === null || year !== lastYear)) {
      rows.push({
        kind: 'year',
        year,
        key: `year-divider-${dividerSequence}-${year}`,
      });
      dividerSequence += 1;
      lastYear = year;
    }
    rows.push({ kind: 'event', event, eventIndex });
  });

  return rows;
}
