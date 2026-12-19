import { describe, expect, it } from 'vitest';
import {
  ENDO_DEFAULT_BODY,
  pathFromEndoSilhouettePoints,
  sampleEndoSilhouetteLayers,
} from '../endoBodyShape';
import {
  ENDO_DEFAULT_MORPH,
  ENDO_MORPH_TARGET_IDS,
  applyEndoMorphEasing,
  easeEndoMorph,
  mixEndoMorphLayers,
  sampleEndoMorphSourceLayers,
  sampleEndoMorphTargetLayers,
  isEndoMorphShapeTarget,
  isEndoMorphTargetId,
} from '../endoMorph';

describe('endoMorph', () => {
  it('builds a distinct silhouette for each morph target', () => {
    const paths = ENDO_MORPH_TARGET_IDS.map((target) => (
      pathFromEndoSilhouettePoints(sampleEndoMorphTargetLayers(target, 7, ENDO_DEFAULT_BODY).body)
    ));
    expect(new Set(paths).size).toBe(ENDO_MORPH_TARGET_IDS.length);
  });

  it('starts at the current body and lands on the target', () => {
    const from = sampleEndoSilhouetteLayers(ENDO_DEFAULT_BODY);
    const to = sampleEndoMorphTargetLayers('question', 1, ENDO_DEFAULT_BODY);
    const start = mixEndoMorphLayers(from, to, 0);
    const end = mixEndoMorphLayers(from, to, 1);
    expect(pathFromEndoSilhouettePoints(start.body)).toBe(pathFromEndoSilhouettePoints(from.body));
    expect(pathFromEndoSilhouettePoints(end.body)).toBe(pathFromEndoSilhouettePoints(to.body));
    expect(pathFromEndoSilhouettePoints(end.body)).not.toBe(pathFromEndoSilhouettePoints(from.body));
  });

  it('builds a wide scalloped cloud with a crown above the cheeks', () => {
    const body = sampleEndoMorphTargetLayers('cloud', 1, ENDO_DEFAULT_BODY).body;
    const top = body.reduce((best, point) => (point.y < best.y ? point : best));
    const left = body.reduce((best, point) => (point.x < best.x ? point : best));
    const right = body.reduce((best, point) => (point.x > best.x ? point : best));
    const width = right.x - left.x;
    const height = Math.max(...body.map((point) => point.y)) - top.y;
    expect(width).toBeGreaterThan(height * 1.2);
    expect(top.x).toBeGreaterThan(42);
    expect(top.x).toBeLessThan(58);
    expect(left.y).toBeGreaterThan(top.y + 14);
    expect(right.y).toBeGreaterThan(top.y + 14);
    const upper = [...body].filter((point) => point.y < top.y + height * 0.45).sort((a, b) => a.x - b.x);
    let puffs = 0;
    for (let index = 1; index < upper.length - 1; index += 1) {
      if (upper[index].y < upper[index - 1].y && upper[index].y < upper[index + 1].y) puffs += 1;
    }
    expect(puffs).toBeGreaterThanOrEqual(3);
  });

  it('changes the random blob when the seed changes', () => {
    const first = pathFromEndoSilhouettePoints(sampleEndoMorphTargetLayers('random', 3, ENDO_DEFAULT_BODY).body);
    const second = pathFromEndoSilhouettePoints(sampleEndoMorphTargetLayers('random', 9, ENDO_DEFAULT_BODY).body);
    expect(second).not.toBe(first);
  });

  it('lets the body melt from one character into another', () => {
    const sponge = { ...ENDO_DEFAULT_BODY, shape: 'sponge' as const };
    const from = sampleEndoMorphSourceLayers(sponge);
    const to = sampleEndoMorphTargetLayers('barbapapa', 1, sponge);
    const start = mixEndoMorphLayers(from, to, 0);
    const end = mixEndoMorphLayers(from, to, 1);
    expect(pathFromEndoSilhouettePoints(start.body)).toBe(pathFromEndoSilhouettePoints(from.body));
    expect(pathFromEndoSilhouettePoints(end.body)).toBe(pathFromEndoSilhouettePoints(to.body));
    expect(pathFromEndoSilhouettePoints(end.body)).not.toBe(pathFromEndoSilhouettePoints(from.body));
    expect(isEndoMorphShapeTarget('barbapapa')).toBe(true);
    expect(isEndoMorphShapeTarget('none')).toBe(false);
    expect(isEndoMorphTargetId('sponge')).toBe(true);
  });

  it('lets easing change how far the mix has gone at the midpoint', () => {
    const linear = applyEndoMorphEasing(ENDO_DEFAULT_MORPH, 'linear');
    const back = applyEndoMorphEasing(ENDO_DEFAULT_MORPH, 'ease-out-back');
    expect(easeEndoMorph(linear, 0.5)).toBeCloseTo(0.5, 2);
    expect(easeEndoMorph(back, 0.5)).not.toBeCloseTo(0.5, 2);
  });
});
