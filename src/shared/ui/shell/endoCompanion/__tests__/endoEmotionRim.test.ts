import { describe, expect, it } from 'vitest';
import { ENDO_DEFAULT_BODY, resolveEndoBodyGeometry } from '../endoBodyShape';
import {
  applyEndoEmotionRim,
  easeEndoEmotionRim,
  lerpEndoEmotionRim,
  resolveEndoEmotionRim,
} from '../endoEmotionRim';

describe('endoEmotionRim', () => {
  it('leans the halo differently for joy, sadness, and anger', () => {
    const rest = resolveEndoEmotionRim('neutral');
    const joy = resolveEndoEmotionRim('joy');
    const sadness = resolveEndoEmotionRim('sadness');
    const anger = resolveEndoEmotionRim('anger');

    expect(joy.rimShiftY).toBeLessThan(rest.rimShiftY);
    expect(sadness.rimShiftY).toBeGreaterThan(rest.rimShiftY);
    expect(anger.rimAsym).toBeGreaterThan(rest.rimAsym);
    expect(joy.size).toBeGreaterThan(rest.size);
    expect(resolveEndoEmotionRim('surprise').size).toBeGreaterThan(rest.size);
    expect(resolveEndoEmotionRim('sleepy').size).toBeLessThan(rest.size);

    const peach = { ...ENDO_DEFAULT_BODY, shape: 'peach' as const, rimAsym: 0.2, rimShiftX: 0, rimShiftY: 0 };
    const joyApplied = applyEndoEmotionRim(peach, 'joy');
    const surpriseApplied = applyEndoEmotionRim(peach, 'surprise');
    const idleApplied = applyEndoEmotionRim(peach, 'neutral');
    const joyPath = resolveEndoBodyGeometry(joyApplied).rimPath;
    const sadPath = resolveEndoBodyGeometry(applyEndoEmotionRim(peach, 'sadness')).rimPath;
    const bodyPath = resolveEndoBodyGeometry(joyApplied).bodyPath;
    const sadBody = resolveEndoBodyGeometry(applyEndoEmotionRim(peach, 'sadness')).bodyPath;

    expect(joyPath).not.toEqual(sadPath);
    expect(bodyPath).toEqual(sadBody);
    expect(surpriseApplied.size).toBeGreaterThan(idleApplied.size);
    expect(idleApplied.size).toBeLessThan(peach.size);
  });

  it('eases and lerps the rim overlay', () => {
    const from = resolveEndoEmotionRim('neutral');
    const to = resolveEndoEmotionRim('surprise');
    const mid = lerpEndoEmotionRim(from, to, 0.5);

    expect(easeEndoEmotionRim(0)).toBe(0);
    expect(easeEndoEmotionRim(1)).toBe(1);
    expect(easeEndoEmotionRim(0.5)).toBeGreaterThan(0.5);
    expect(mid.rimScale).toBeCloseTo((from.rimScale + to.rimScale) / 2, 5);
    expect(mid.rimShiftY).toBeCloseTo((from.rimShiftY + to.rimShiftY) / 2, 5);
    expect(mid.size).toBeCloseTo((from.size + to.size) / 2, 5);
  });
});
