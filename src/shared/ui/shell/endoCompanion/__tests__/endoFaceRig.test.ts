import { describe, expect, it } from 'vitest';
import { resolveEndoBrowGeometry } from '../endoFaceGeometry';
import { ENDO_DEFAULT_RIG, resolveEndoFaceRig } from '../endoFaceRig';

describe('endoFaceRig', () => {
  it('keeps anger inner brows lower than surprise and knits fear while raising it', () => {
    const anger = resolveEndoFaceRig({ emotion: 'anger' });
    const surprise = resolveEndoFaceRig({ emotion: 'surprise' });
    const fear = resolveEndoFaceRig({ emotion: 'fear' });
    const joy = resolveEndoFaceRig({ emotion: 'joy' });

    expect(anger.browInnerY).toBeLessThan(surprise.browInnerY);
    expect(surprise.browKnit).toBe(0);
    expect(fear.browKnit).toBeGreaterThan(0.5);
    expect(fear.browInnerY).toBeGreaterThan(0.5);
    expect(joy.mouthCurve).toBeGreaterThan(0.7);
    expect(joy.cheekRaise).toBeGreaterThan(0.5);
  });

  it('closes both eyes when blinking and clamps playground overrides', () => {
    const blink = resolveEndoFaceRig({ emotion: 'surprise', blinking: true });
    const clamped = resolveEndoFaceRig({
      emotion: 'neutral',
      override: { browKnit: 4, lookX: 8, blush: -2 },
    });

    expect(blink.eyeOpen).toBeLessThan(0.2);
    expect(blink.winkLeft).toBe(1);
    expect(blink.winkRight).toBe(1);
    expect(clamped.browKnit).toBe(1);
    expect(clamped.lookX).toBe(1);
    expect(clamped.blush).toBe(0);
  });
});

describe('endoFaceGeometry', () => {
  it('pulls inner brows toward the center when knit increases', () => {
    const rest = resolveEndoBrowGeometry(ENDO_DEFAULT_RIG, 'left');
    const knit = resolveEndoBrowGeometry({ ...ENDO_DEFAULT_RIG, browKnit: 1 }, 'left');
    expect(knit.innerX).toBeGreaterThan(rest.innerX);
  });

  it('raises the right brow when asymmetry is positive', () => {
    const rig = { ...ENDO_DEFAULT_RIG, browAsym: 0.8 };
    const left = resolveEndoBrowGeometry(rig, 'left');
    const right = resolveEndoBrowGeometry(rig, 'right');
    expect(right.innerY).toBeLessThan(left.innerY);
  });
});
