// @vitest-environment jsdom
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CultureContext, type CultureContextValue } from '../CultureContext';
import { DisplayDate } from '../displayDate';
import { localeWithCalendar } from '../MountCultureResolver';

const text = (locale: string | null, calendar: string, node: React.ReactElement): string => {
  const markup = renderToStaticMarkup(locale
    ? <CultureContext.Provider value={{ locale, calendar } as CultureContextValue}>{node}</CultureContext.Provider>
    : node);
  return markup.replace(/<[^>]+>/g, '');
};

describe('culture calendar', () => {
  const day = <DisplayDate value="2026-12-23T10:00:00.000Z" />;

  it('shows a date in the calendar of the culture', () => {
    expect(text('fa-IR', 'jalali', day)).toBe('1405-10-02');
    expect(text('en-US', 'gregorian', day)).toBe('2026-12-23');
    expect(text(null, '', day)).toBe('2026-12-23');
  });

  it('shows date and time in the calendar of the culture', () => {
    const at = <DisplayDate value="2026-12-23T10:00:00.000Z" withTime />;
    expect(text('fa-IR', 'jalali', at)).toContain('۱۴۰۵');
    expect(text(localeWithCalendar('fa-IR', 'gregorian'), 'gregorian', at)).toContain('۲۰۲۶');
  });

  it('marks a missing or invalid date', () => {
    expect(text('fa-IR', 'jalali', <DisplayDate value={null} />)).toBe('—');
    expect(text('fa-IR', 'jalali', <DisplayDate value="invalid" />)).toBe('—');
    expect(text('fa-IR', 'jalali', <DisplayDate value={null} empty="never" />)).toBe('never');
  });

  it('names the calendar only when the locale does not already show it', () => {
    expect(localeWithCalendar('fa-IR', 'jalali')).toBe('fa-IR');
    expect(localeWithCalendar('en-US', 'gregorian')).toBe('en-US');
    expect(localeWithCalendar('ar-IQ', 'gregorian')).toBe('ar-IQ');
    expect(localeWithCalendar('en-US', 'jalali')).toBe('en-US-u-ca-persian');
  });
});

/** Code that shows a date in a fixed calendar, or in the browser's own language. */
const FIXED_CALENDAR = [
  /\bformatDisplayDateYmd\b/,
  /\w(?:At|Until|_at)\.(?:trim\(\)\.)?slice\(0, 10\)/,
  /\.toLocaleDateString\(\s*(?:\)|['"`]|undefined)/,
  /new Date\([^;\n]*\)\.toLocaleString\(\s*(?:\)|['"`]|undefined)/,
];

const UI_ROOTS = ['features', 'components', 'domain', 'widgets', 'pages', 'layouts', 'app', 'shared/ui', 'shared/attributes', 'shared/profile'];

it('no page shows a date in a fixed calendar (ui.i18n.culture-calendar)', () => {
  const src = path.resolve(process.cwd(), 'src');
  const hits: string[] = [];
  for (const root of UI_ROOTS) {
    let files: string[] = [];
    try {
      files = readdirSync(path.join(src, root), { recursive: true }) as string[];
    } catch {
      continue;
    }
    for (const file of files) {
      if (!/\.tsx?$/.test(file) || /__tests__|\.test\./.test(file)) continue;
      const lines = readFileSync(path.join(src, root, file), 'utf8').split('\n');
      lines.forEach((line, index) => {
        if (FIXED_CALENDAR.some((pattern) => pattern.test(line))) hits.push(`${root}/${file}:${index + 1} ${line.trim()}`);
      });
    }
  }
  expect(hits, 'Use DisplayDate / useDisplayDate (src/core/culture/displayDate.tsx).').toEqual([]);
});
