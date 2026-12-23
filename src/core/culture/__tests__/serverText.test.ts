import { describe, expect, it } from 'vitest';
import { WORK_REASONS, workReasonTextKey } from '../../../shared/api/contracts/ai/workReason';
import us from '../../system-extensions/culture-packs/us/bundle.ts';
import ir from '../../system-extensions/culture-packs/ir/bundle.ts';
import iq from '../../system-extensions/culture-packs/iq/bundle.ts';
import { serverText } from '../serverText';

describe('serverText', () => {
  it('writes a notification in the language asked for, English otherwise', async () => {
    const params = { title: 'X', count: 3 };
    expect(await serverText('endo.notice.pausedAfterFailures', 'fa-IR', params)).toBe(ir['endo.notice.pausedAfterFailures']!.replace('{count}', '3').replace('{title}', 'X'));
    expect(await serverText('endo.notice.failed', 'ar', params)).toBe(iq['endo.notice.failed']!.replace('{title}', 'X'));
    expect(await serverText('endo.notice.failed', 'de', params)).toBe('Not done: X');
    expect(await serverText('endo.notice.failed', undefined, params)).toBe('Not done: X');
  });

  it('leaves braces inside a value alone', async () => {
    expect(await serverText('endo.notice.workflowAsks.body', 'en', { workflow: '{title} $&' })).toContain('"{title} $&"');
  });

  it('has a text for every reason work waits, in every language', () => {
    const missing = WORK_REASONS.flatMap((reason) => [us, ir, iq].filter((pack) => !(pack as Record<string, string>)[workReasonTextKey(reason)!]).map(() => reason));
    expect(missing).toEqual([]);
    expect(workReasonTextKey('grant_expired')).toBe('endo.work.reason.expired');
    expect(workReasonTextKey('something_new')).toBeNull();
  });
});
