import { describe, expect, it, beforeEach } from 'vitest';
import {
  claimEndoHost,
  releaseEndoHost,
  resetEndoHostRegistryForTests,
} from '../endoHostRegistry';

describe('endoHostRegistry', () => {
  beforeEach(() => {
    resetEndoHostRegistryForTests();
  });

  it('grants first claimant ownership', () => {
    expect(claimEndoHost('host-a', 0)).toBe(true);
    expect(claimEndoHost('host-b', 0)).toBe(false);
  });

  it('allows higher-priority host to preempt', () => {
    expect(claimEndoHost('shell-host', 0)).toBe(true);
    expect(claimEndoHost('global-host', 100)).toBe(true);
    expect(claimEndoHost('shell-host', 0)).toBe(false);
  });

  it('releases ownership for next claimant', () => {
    expect(claimEndoHost('host-a', 0)).toBe(true);
    releaseEndoHost('host-a');
    expect(claimEndoHost('host-b', 0)).toBe(true);
  });
});
