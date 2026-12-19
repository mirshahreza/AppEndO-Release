// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  decidePostLoginRoute,
  noteAuthRedirect,
  resetAuthRedirectGuardForTests,
} from '../authRedirectGuard';

describe('auth redirect loop', () => {
  it('does not leave login on a stale flag before me and mounts are ready', () => {
    resetAuthRedirectGuardForTests();
    expect(decidePostLoginRoute({
      meConfirmed: false,
      bootFetching: false,
      mountCount: 0,
      destination: '/us/studio',
    })).toEqual({ action: 'stay', reason: 'no-session' });
    expect(decidePostLoginRoute({
      meConfirmed: true,
      bootFetching: true,
      mountCount: 0,
      destination: '/us/studio',
    })).toEqual({ action: 'wait' });
    expect(decidePostLoginRoute({
      meConfirmed: true,
      bootFetching: false,
      mountCount: 0,
      destination: '/us/studio',
    })).toEqual({ action: 'stay', reason: 'mounts-pending' });
  });

  it('routes only after me is confirmed and the refetched boot has mounts', () => {
    resetAuthRedirectGuardForTests();
    expect(decidePostLoginRoute({
      meConfirmed: true,
      bootFetching: false,
      mountCount: 2,
      destination: '/us/studio',
      now: 1_000,
    })).toEqual({ action: 'go', to: '/us/studio' });
  });

  it('stops after more than two auth redirects within five seconds', () => {
    resetAuthRedirectGuardForTests();
    expect(noteAuthRedirect(10_000)).toBe('ok');
    expect(noteAuthRedirect(11_000)).toBe('ok');
    expect(noteAuthRedirect(12_000)).toBe('blocked');
    expect(decidePostLoginRoute({
      meConfirmed: true,
      bootFetching: false,
      mountCount: 2,
      destination: '/us/studio',
      now: 13_000,
    })).toEqual({ action: 'stay', reason: 'redirect-loop' });
  });
});
