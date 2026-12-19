import { describe, expect, it } from 'vitest';
import {
  buildHrefWithEndoLaunch,
  encodeEndoLaunchDeepLinkToken,
  parseEndoLaunchDeepLinkToken,
  parseEndoLaunchFromSearchParams,
  setEndoLaunchOnSearchParams,
} from '../endoLaunchDeepLink';

describe('endoLaunchDeepLink (CACL-Q8)', () => {
  it('round-trips feedback and work-item tokens', () => {
    expect(encodeEndoLaunchDeepLinkToken({ type: 'feedback', id: 31 })).toBe('v1.feedback.31');
    expect(parseEndoLaunchDeepLinkToken('v1.work-item.9')).toEqual({ type: 'work-item', id: 9 });
  });

  it('rejects invalid tokens', () => {
    expect(parseEndoLaunchDeepLinkToken('')).toBeNull();
    expect(parseEndoLaunchDeepLinkToken('v2.feedback.1')).toBeNull();
    expect(parseEndoLaunchDeepLinkToken('v1.task.1')).toBeNull();
    expect(parseEndoLaunchDeepLinkToken('v1.feedback.0')).toBeNull();
  });

  it('syncs search params and href builders', () => {
    const params = new URLSearchParams('tab=1');
    const next = setEndoLaunchOnSearchParams(params, { type: 'feedback', id: 2 });
    expect(parseEndoLaunchFromSearchParams(next)).toEqual({ type: 'feedback', id: 2 });
    expect(buildHrefWithEndoLaunch('/ir/studio/inbox?tab=1', { type: 'feedback', id: 2 }))
      .toBe('/ir/studio/inbox?tab=1&appendo=v1.feedback.2');
    expect(buildHrefWithEndoLaunch('/ir/studio/inbox?appendo=v1.feedback.2', null))
      .toBe('/ir/studio/inbox');
  });
});