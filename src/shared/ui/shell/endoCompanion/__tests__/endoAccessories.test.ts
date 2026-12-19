import { describe, expect, it } from 'vitest';
import {
  ENDO_ACCESSORY_IDS,
  lerpEndoAccessoryPose,
  resolveEndoAccessoryMood,
  resolveEndoAccessoryPaint,
  resolveEndoAccessoryPose,
} from '../endoAccessories';

describe('endoAccessories', () => {
  it('lifts the hat and widens glasses on surprise and search faces', () => {
    const rest = resolveEndoAccessoryMood('neutral');
    const surprise = resolveEndoAccessoryMood('surprise');
    const curious = resolveEndoAccessoryMood('curious');
    const thinking = resolveEndoAccessoryMood('thinking');

    expect(ENDO_ACCESSORY_IDS).toEqual(['hat', 'glasses', 'headphones']);
    expect(surprise.hat.lift).toBeGreaterThan(rest.hat.lift);
    expect(curious.hat.lift).toBeGreaterThan(rest.hat.lift);
    expect(thinking.hat.lift).toBeGreaterThan(rest.hat.lift);
    expect(surprise.glasses.scale).toBeGreaterThan(rest.glasses.scale);
    expect(curious.glasses.scale).toBeGreaterThan(rest.glasses.scale);
    expect(thinking.glasses.scale).toBeGreaterThan(1);
  });

  it('slips sleepy accessories and tilts headphones on thinking', () => {
    const restHat = resolveEndoAccessoryPose('hat', 'neutral');
    const sleepyHat = resolveEndoAccessoryPose('hat', 'sleepy');
    const thinkingCans = resolveEndoAccessoryPose('headphones', 'thinking');

    expect(sleepyHat.lift).toBeLessThan(restHat.lift);
    expect(Math.abs(sleepyHat.tilt)).toBeGreaterThan(Math.abs(restHat.tilt));
    expect(thinkingCans.tilt).not.toBe(0);
  });

  it('resolves a dedicated accessory paint apart from the body gel', () => {
    const cherry = resolveEndoAccessoryPaint();
    const cobalt = resolveEndoAccessoryPaint('cobalt');
    expect(cherry.id).toBe('cherry');
    expect(cobalt.mid).toBe('#3d7ee8');
    expect(cobalt.mid).not.toBe(cherry.mid);
  });

  it('lerps accessory poses', () => {
    const from = resolveEndoAccessoryPose('glasses', 'neutral');
    const to = resolveEndoAccessoryPose('glasses', 'surprise');
    const mid = lerpEndoAccessoryPose(from, to, 0.5);
    expect(mid.scale).toBeCloseTo((from.scale + to.scale) / 2, 5);
  });
});
