import { describe, expect, it } from 'vitest';
import { createPageSpeedCollector } from '../pageSpeedReporter';

describe('page speed collector', () => {
  it('gives each measurement to the route that was open when it started', () => {
    const collector = createPageSpeedCollector('/studio/users');
    collector.painted(800);
    collector.painted(1200.4);
    collector.navigated('/studio/roles', 5_000);
    // The click that navigated is reported after the navigation.
    collector.interacted(4_990, 120);
    collector.interacted(6_000, 48);
    expect(collector.take(9_000)).toEqual([
      { route: '/studio/users', lcpMs: 1200, inpMs: 120, cls: undefined },
      { route: '/studio/roles', lcpMs: undefined, inpMs: 48, cls: undefined },
    ]);
    expect(collector.take(9_500)).toEqual([]);
    collector.painted(9_900);
    collector.interacted(9_800, 56);
    expect(collector.take(10_000)).toEqual([{ route: '/studio/roles', lcpMs: undefined, inpMs: 56, cls: undefined }]);
  });

  it('takes the worst burst of layout shifts, not their sum', () => {
    const collector = createPageSpeedCollector('/');
    collector.shifted(100, 0.05);
    collector.shifted(600, 0.1);
    collector.shifted(5_000, 0.02);
    expect(collector.take(6_000)[0]!.cls).toBe(0.15);
  });
});
