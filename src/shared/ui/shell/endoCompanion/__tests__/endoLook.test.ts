import { describe, expect, it } from 'vitest';
import {
  ENDO_DEFAULT_LOOK,
  ENDO_LOOK_IDS,
  ENDO_LOOK_META,
  endoLookShowsAccessories,
  endoLookShowsGel,
  endoLookShowsPaint,
  endoLookShowsColor,
  endoLookUsesInkFace,
  isEndoLookId,
} from '../endoLook';

describe('endoLook', () => {
  it('names every look and keeps candy as the gel default', () => {
    expect(ENDO_DEFAULT_LOOK).toBe('candy');
    expect(ENDO_LOOK_IDS.map((id) => ENDO_LOOK_META[id].label)).toEqual([
      'Candy gel',
      'Contour',
      'Watercolor',
      'Gouache',
      'Sumi',
      'Charcoal',
      'Graphite',
      'Realistic',
      'Woodcut',
      'Pastel',
    ]);
    expect(isEndoLookId('wash')).toBe(true);
    expect(isEndoLookId('graphite')).toBe(true);
    expect(isEndoLookId('realistic')).toBe(true);
    expect(isEndoLookId('schematic')).toBe(false);
  });

  it('shows gel chrome only on candy and ink faces on the drawing looks', () => {
    expect(endoLookShowsGel('candy')).toBe(true);
    expect(endoLookShowsAccessories('candy')).toBe(true);
    expect(endoLookShowsPaint('candy')).toBe(true);
    expect(endoLookUsesInkFace('candy')).toBe(false);
    expect(endoLookShowsGel('contour')).toBe(false);
    expect(endoLookShowsPaint('contour')).toBe(false);
    expect(endoLookUsesInkFace('contour')).toBe(true);
    expect(endoLookShowsGel('wash')).toBe(false);
    expect(endoLookShowsPaint('wash')).toBe(true);
    expect(endoLookUsesInkFace('woodcut')).toBe(true);
    expect(endoLookShowsColor('candy')).toBe(true);
    expect(endoLookShowsColor('graphite')).toBe(false);
    expect(endoLookShowsPaint('graphite')).toBe(true);
    expect(endoLookUsesInkFace('graphite')).toBe(true);
    expect(endoLookShowsColor('realistic')).toBe(true);
    expect(endoLookShowsPaint('realistic')).toBe(true);
    expect(endoLookShowsGel('realistic')).toBe(false);
    expect(endoLookUsesInkFace('realistic')).toBe(false);
  });
});
