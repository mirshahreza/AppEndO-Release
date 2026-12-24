import React, { useMemo } from 'react';
import { EMPTY_DATE_TEXT, formatGridDateForCalendar, normalizeGridDateInput } from '../../shared/lib/gridDateFormat';
import { formatLocaleDateTime } from '../../shared/lib/localeDateTime';
import { useOptionalCulture } from './CultureContext';

type DateInput = string | null | undefined;

type DisplayDateFormats = {
  /** Date only, `YYYY-MM-DD` in the calendar of the culture. */
  date: (value: DateInput, empty?: string) => string;
  /** Date and time, in the language and calendar of the culture. */
  dateTime: (value: DateInput, empty?: string) => string;
};

/** Dates as the page's culture shows them (`ui.i18n.culture-calendar`). Stored values and exports stay Gregorian. */
export function useDisplayDate(): DisplayDateFormats {
  const culture = useOptionalCulture();
  const locale = culture?.locale;
  const calendar = culture?.calendar ?? 'gregorian';
  return useMemo(() => {
    const usable = (value: DateInput): value is string => Boolean(value) && !Number.isNaN(Date.parse(value!));
    return {
      date: (value, empty = EMPTY_DATE_TEXT) => (
        usable(value) ? formatGridDateForCalendar(normalizeGridDateInput(value), calendar) : empty
      ),
      dateTime: (value, empty = EMPTY_DATE_TEXT) => (usable(value) ? formatLocaleDateTime(value, locale) : empty),
    };
  }, [calendar, locale]);
}

/** One date inside a cell or a line of text; for a plain string use `useDisplayDate`. */
export const DisplayDate: React.FC<{ value: DateInput; withTime?: boolean; empty?: string }> = ({
  value,
  withTime = false,
  empty,
}) => {
  const format = useDisplayDate();
  return withTime
    ? <bdi>{format.dateTime(value, empty)}</bdi>
    : <bdi dir="ltr">{format.date(value, empty)}</bdi>;
};
