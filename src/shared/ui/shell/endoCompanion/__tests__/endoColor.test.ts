import { describe, expect, it } from 'vitest';
import { DEFAULT_ACCENT_HEX } from '../../../../theme/accentColorUtils';
import { getAccentMatrixSwatch } from '../../../../theme/accentPalettes';
import {
  ENDO_CHARACTER_GEL,
  ENDO_DEFAULT_COLOR_MODE,
  gelPaletteFromHex,
  mixEndoGelPalette,
  resolveEndoGelPalette,
  resolveEndoPaletteHex,
} from '../endoColor';

describe('endoColor', () => {
  it('keeps peach as fruit flesh and barbapapa as cotton-candy pink', () => {
    expect(ENDO_CHARACTER_GEL.peach.lo).toBe('#f0b396');
    expect(ENDO_CHARACTER_GEL.peach.hi).toBe('#fff8f3');
    expect(ENDO_CHARACTER_GEL.barbapapa.mid).toBe('#f3b0cf');
    expect(ENDO_CHARACTER_GEL.sponge.mid).toBe('#ffe66d');
    expect(ENDO_CHARACTER_GEL.crab.lo).toBe('#d4452e');
    expect(ENDO_CHARACTER_GEL.bacteria.lo).toBe('#7cb342');
  });

  it('uses the original character gel by default', () => {
    const peach = resolveEndoGelPalette({ mode: ENDO_DEFAULT_COLOR_MODE, shape: 'peach' });
    const crab = resolveEndoGelPalette({ mode: 'character', shape: 'crab' });
    expect(peach.lo).toBe('#f0b396');
    expect(crab.lo).not.toBe(peach.lo);
  });

  it('tints the gel from the current theme hex', () => {
    const theme = resolveEndoGelPalette({
      mode: 'theme',
      shape: 'peach',
      themeHex: '#0078D4',
    });
    expect(theme.lo).not.toBe(ENDO_CHARACTER_GEL.peach.lo);
    expect(theme.hi).not.toBe('#000000');
  });

  it('tints the gel from an accent palette swatch', () => {
    const cranberry = getAccentMatrixSwatch('cranberry-core');
    expect(cranberry).toBeTruthy();
    const palette = resolveEndoGelPalette({
      mode: 'palette',
      shape: 'peach',
      paletteSwatchId: 'cranberry-core',
    });
    expect(resolveEndoPaletteHex('cranberry-core').toUpperCase()).toBe(cranberry?.hex.toUpperCase());
    expect(palette.lo).not.toBe(ENDO_CHARACTER_GEL.peach.lo);
  });

  it('lifts near-black palette colors so the gel never collapses to a silhouette', () => {
    const dark = gelPaletteFromHex('#111111');
    expect(dark.hi).not.toBe('#000000');
    expect(dark.hi.toLowerCase()).not.toBe('#111111');
    expect(dark.lo).not.toBe('#000000');
    expect(gelPaletteFromHex(DEFAULT_ACCENT_HEX).mid).not.toBe(ENDO_CHARACTER_GEL.peach.mid);
  });

  it('mixes character gels so a morph can tint from sponge yellow into barbapapa pink', () => {
    const from = ENDO_CHARACTER_GEL.sponge;
    const to = ENDO_CHARACTER_GEL.barbapapa;
    expect(mixEndoGelPalette(from, to, 0).mid).toBe(from.mid);
    expect(mixEndoGelPalette(from, to, 1).mid).toBe(to.mid);
    expect(mixEndoGelPalette(from, to, 0.5).mid).not.toBe(from.mid);
    expect(mixEndoGelPalette(from, to, 0.5).mid).not.toBe(to.mid);
  });
});
