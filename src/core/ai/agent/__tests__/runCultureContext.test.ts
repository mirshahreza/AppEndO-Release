import { describe, expect, it } from 'vitest';
import { formatRunCultureBlock, isValidTimeZone, replyLanguageOf, resolveRunCultureContext } from '../runCultureContext';

const NOW = new Date('2026-12-18T21:30:00Z');

describe('#31 run culture context', () => {
  it('uses the chat culture and its calendar', () => {
    const context = resolveRunCultureContext({ cultureId: 'ir', timeZone: 'Asia/Tehran' });
    expect(context).toEqual({ cultureId: 'ir', language: 'fa', calendar: 'jalali', timeZone: 'Asia/Tehran' });
    const block = formatRunCultureBlock(context, NOW);
    // 21:30 UTC is already the next day in Tehran (+03:30).
    expect(block).toContain('Today is 2026-12-19 (Saturday) in the user\'s time zone Asia/Tehran.');
    expect(block).toContain('calendar is jalali; today there is');
    expect(block).toContain('1405');
    expect(block).toContain('ISO 8601');
  });

  it('falls back to the application default culture for an unknown id', () => {
    const context = resolveRunCultureContext({ cultureId: 'zz-unknown' });
    expect(context.cultureId).toBe('us');
    expect(context.calendar).toBe('gregorian');
    expect(formatRunCultureBlock({ ...context, timeZone: 'UTC' }, NOW)).not.toContain('calendar is');
  });

  it('takes the culture default time zone when the chat sends none or an invalid one', () => {
    expect(resolveRunCultureContext({ cultureId: 'iq', timeZone: 'Not/AZone' }).timeZone).toBe('Asia/Baghdad');
    expect(isValidTimeZone('Asia/Baghdad')).toBe(true);
    expect(isValidTimeZone('Not/AZone')).toBe(false);
  });

  it('reads the reply language from the message, whatever the page culture is', () => {
    expect(replyLanguageOf('Build a hello function')).toBe('en');
    expect(replyLanguageOf('\u06CC\u06A9 \u062A\u0627\u0628\u0639 qa-hello')).toBe('fa');
    expect(replyLanguageOf('\u0623\u0646\u0634\u0626 \u062F\u0627\u0644\u0629')).toBe('ar');
  });
});
