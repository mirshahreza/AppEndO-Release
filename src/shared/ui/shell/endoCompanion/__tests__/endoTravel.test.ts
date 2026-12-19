import { describe, expect, it } from 'vitest';
import {
  ENDO_DEFAULT_TRAVEL,
  applyEndoTravelEasing,
  cssEndoTravelEasing,
  easeEndoTravel,
  mergeEndoTravelRig,
  pingPongEndoTravelTime,
  sampleEndoTravel,
} from '../endoTravel';

describe('endoTravel', () => {
  it('rests the companion in the center of the playground', () => {
    expect(ENDO_DEFAULT_TRAVEL.fromX).toBe(50);
    expect(ENDO_DEFAULT_TRAVEL.fromY).toBe(50);
    expect(sampleEndoTravel(ENDO_DEFAULT_TRAVEL, 0)).toMatchObject({ x: 50, y: 50 });
  });

  it('samples a linear hop at the midpoint', () => {
    const rig = applyEndoTravelEasing({
      ...ENDO_DEFAULT_TRAVEL,
      fromX: 0,
      fromY: 0,
      toX: 100,
      toY: 50,
    }, 'linear');
    expect(sampleEndoTravel(rig, 0)).toMatchObject({ x: 0, y: 0, progress: 0 });
    expect(sampleEndoTravel(rig, 1)).toMatchObject({ x: 100, y: 50, progress: 1 });
    const mid = sampleEndoTravel(rig, 0.5);
    expect(mid.x).toBeCloseTo(50, 5);
    expect(mid.y).toBeCloseTo(25, 5);
  });

  it('lets ease-out run ahead of linear, and back-out overshoot the end before landing', () => {
    const linear = applyEndoTravelEasing(ENDO_DEFAULT_TRAVEL, 'linear');
    const easeOut = applyEndoTravelEasing(ENDO_DEFAULT_TRAVEL, 'ease-out-cubic');
    const backOut = applyEndoTravelEasing(ENDO_DEFAULT_TRAVEL, 'ease-out-back');
    expect(easeEndoTravel(easeOut, 0.4)).toBeGreaterThan(easeEndoTravel(linear, 0.4));
    expect(easeEndoTravel(backOut, 0.85)).toBeGreaterThan(1);
    expect(cssEndoTravelEasing(backOut)).toContain('cubic-bezier(');
  });

  it('clamps playground travel values and custom bezier handles', () => {
    const rig = mergeEndoTravelRig({
      fromX: -20,
      toX: 140,
      durationMs: 12,
      bezierX1: -1,
      bezierY1: 9,
      easing: 'nope' as never,
    });
    expect(rig.fromX).toBe(0);
    expect(rig.toX).toBe(100);
    expect(rig.durationMs).toBe(120);
    expect(rig.bezierX1).toBe(0);
    expect(rig.bezierY1).toBe(2);
    expect(rig.easing).toBe('custom');
  });

  it('ping-pongs looped time and finishes a one-shot hop', () => {
    expect(pingPongEndoTravelTime(450, 900, false)).toEqual({ time: 0.5, done: false });
    expect(pingPongEndoTravelTime(900, 900, false)).toEqual({ time: 1, done: true });
    expect(pingPongEndoTravelTime(1350, 900, true).time).toBeCloseTo(0.5, 5);
    expect(pingPongEndoTravelTime(1350, 900, true).done).toBe(false);
  });
});
