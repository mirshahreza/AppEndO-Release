import { describe, expect, it } from 'vitest';
import { resolveEndoAccessoryMood } from '../endoAccessories';
import {
  applyEndoPointerLookToMood,
  resolveEndoPointerLook,
} from '../endoPointerLook';

describe('endoPointerLook', () => {
  it('looks toward the pointer and clamps the range', () => {
    const right = resolveEndoPointerLook(140, 50, { x: 50, y: 50 });
    const up = resolveEndoPointerLook(50, 0, { x: 50, y: 50 });
    const far = resolveEndoPointerLook(400, 50, { x: 50, y: 50 });

    expect(right.lookX).toBeGreaterThan(0);
    expect(up.lookY).toBeLessThan(0);
    expect(far.lookX).toBe(1);
  });

  it('leans accessories toward the pointer when follow is on', () => {
    const rest = resolveEndoAccessoryMood('neutral');
    const leaned = applyEndoPointerLookToMood(rest, { lookX: 1, lookY: -0.5 });
    expect(leaned.hat.tilt).toBeGreaterThan(rest.hat.tilt);
    expect(leaned.glasses.shiftX).toBeGreaterThan(rest.glasses.shiftX);
    expect(leaned.hat.lift).toBeGreaterThan(rest.hat.lift);
  });
});
