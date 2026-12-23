import { resolveDatePickerI18nLocale } from '../../../shared/lib/designerDatePickerConfig';

/** #203 — times of a schedule as its user reads them: their language and calendar, in the schedule's own time zone. */
export const formatScheduleTimes = (times: readonly string[], timeZone: string, locale: string, calendar: string): string => {
  const format = new Intl.DateTimeFormat(resolveDatePickerI18nLocale(calendar, locale), {
    timeZone, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  });
  return times.map((at) => format.format(new Date(at))).join(' · ');
};
