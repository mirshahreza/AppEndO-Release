import type { CultureCalendarId } from '../../../shared/api/contracts/systemExtensions/types';
import { getDefaultCulturePackId } from '../../culture/CultureRegistry';
import { resolveCultureById } from '../../culture/MountCultureResolver';

/**
 * #31 Phase 1 — the run knows the user's time zone, calendar and language from the current
 * culture (falling back to the application's default culture), and operations take ISO dates.
 *
 * The block carries today's date, not the clock time: it sits in the cached system prompt, so it
 * may change once a day, not every turn.
 */
export type RunCultureContext = {
  cultureId: string;
  language: string;
  calendar: CultureCalendarId;
  timeZone: string;
};

const INTL_CALENDAR: Record<CultureCalendarId, string> = {
  gregorian: 'gregory',
  jalali: 'persian',
  hijri: 'islamic-umalqura',
  hebrew: 'hebrew',
};

export const isValidTimeZone = (value: string | undefined): value is string => {
  if (!value?.trim()) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value.trim() });
    return true;
  } catch {
    return false;
  }
};

/**
 * The language a server-written line must have to match the assistant's reply, which follows the
 * user's message and not the culture of the page. Persian has letters that Arabic does not.
 */
export const replyLanguageOf = (userText: string): 'en' | 'fa' | 'ar' => {
  if (!/[\u0600-\u06FF]/.test(userText)) return 'en';
  return /[\u067E\u0686\u0698\u06A9\u06AF\u06CC]/.test(userText) ? 'fa' : 'ar';
};

const serverTimeZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

/**
 * The culture the chat runs in. An unknown or missing id falls back to the application's default
 * culture; a time zone from the chat (a mount override) wins over the culture's own.
 */
export const resolveRunCultureContext = (
  requested?: { cultureId?: string; timeZone?: string },
): RunCultureContext => {
  const requestedId = requested?.cultureId?.trim();
  const fromRequest = requestedId ? resolveCultureById(requestedId) : undefined;
  const culture = fromRequest && fromRequest.cultureId === requestedId
    ? fromRequest
    : resolveCultureById(getDefaultCulturePackId());
  const timeZone = [requested?.timeZone?.trim(), culture.timezone].find(isValidTimeZone) ?? serverTimeZone();
  return {
    cultureId: culture.cultureId,
    language: culture.language,
    calendar: culture.calendar,
    timeZone,
  };
};

const datePart = (parts: Intl.DateTimeFormatPart[], type: Intl.DateTimeFormatPartTypes): string => (
  parts.find((part) => part.type === type)?.value ?? ''
);

export const formatRunCultureBlock = (context: RunCultureContext, now: Date = new Date()): string => {
  const isoParts = new Intl.DateTimeFormat('en-US', {
    timeZone: context.timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'long',
  }).formatToParts(now);
  const isoDate = `${datePart(isoParts, 'year')}-${datePart(isoParts, 'month')}-${datePart(isoParts, 'day')}`;
  const weekday = datePart(isoParts, 'weekday');
  const lines = [
    'Run context:',
    `- Today is ${isoDate} (${weekday}) in the user's time zone ${context.timeZone}.`,
  ];
  if (context.calendar !== 'gregorian') {
    const calendarDate = new Intl.DateTimeFormat(`en-US-u-ca-${INTL_CALENDAR[context.calendar]}`, {
      timeZone: context.timeZone,
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(now);
    lines.push(`- The user's calendar is ${context.calendar}; today there is ${calendarDate}.`);
  }
  lines.push(
    `- Culture: ${context.cultureId}, language ${context.language}.`,
    '- Operations and tools take ISO 8601 dates (YYYY-MM-DD) and date-times with a time zone. '
      + 'Convert dates the user gives in their calendar to ISO before a call, and show dates back in their calendar.',
  );
  return lines.join('\n');
};
