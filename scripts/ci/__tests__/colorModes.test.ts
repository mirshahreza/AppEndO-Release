import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildColorModesCss, COLOR_MODES_CSS, TAILWIND_THEME_CSS } from '../../codegen-color-modes';
import { contrastRatio, reportContrastFailures, resolveColor } from '../colorModeContrast';

describe('color modes (#116 step 7)', () => {
  it('colorModes.css matches its generator (npx tsx scripts/codegen-color-modes.ts)', () => {
    const expected = buildColorModesCss(fs.readFileSync(TAILWIND_THEME_CSS, 'utf8'));
    expect(fs.readFileSync(COLOR_MODES_CSS, 'utf8').replace(/\r\n/g, '\n')).toBe(expected);
  });

  it('computes WCAG contrast', () => {
    expect(contrastRatio(resolveColor('#000000', {}), resolveColor('white', {}))).toBeCloseTo(21, 1);
    expect(contrastRatio(resolveColor('#767676', {}), resolveColor('white', {}))).toBeCloseTo(4.54, 2);
  });

  it('text inks reach AA on every surface and tint in Dim and Dark', () => {
    expect(reportContrastFailures()).toEqual([]);
  });
});
