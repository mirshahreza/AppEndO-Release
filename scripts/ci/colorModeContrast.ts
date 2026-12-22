// Resolves the colors of src/shared/theme/colorModes.css (var, hex, rgb, oklch, color-mix) and reports text / surface
// pairs below WCAG AA (#116 step 7c). Run: npx tsx scripts/ci/colorModeContrast.ts
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import { buildColorModesCss, HUES, TAILWIND_THEME_CSS } from '../codegen-color-modes';
import { ACCENT_MATRIX_SWATCHES } from '../../src/shared/theme/accentPalettes';

export type ColorMode = 'dim' | 'dark';
export type ContrastFinding = { mode: ColorMode; text: string; surface: string; ratio: number; needed: number };

type Vec = [number, number, number];
type Vars = Record<string, string>;

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGamma = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
const clamp01 = (c: number) => Math.min(1, Math.max(0, c));

const oklabToSrgb = ([l, a, b]: Vec): Vec => {
  const [L, M, S] = [
    (l + 0.3963377774 * a + 0.2158037573 * b) ** 3,
    (l - 0.1055613458 * a - 0.0638541728 * b) ** 3,
    (l - 0.0894841775 * a - 1.291485548 * b) ** 3,
  ];
  return [
    4.0767416621 * L - 3.3077115913 * M + 0.2309699292 * S,
    -1.2684380046 * L + 2.6097574011 * M - 0.3413193965 * S,
    -0.0041960863 * L - 0.7034186147 * M + 1.707614701 * S,
  ].map((c) => toGamma(clamp01(c))) as Vec;
};
const srgbToOklab = (rgb: Vec): Vec => {
  const [r, g, b] = rgb.map(toLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
};

/** Splits on commas that are not inside parentheses. */
const splitArgs = (value: string): string[] => {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < value.length; i += 1) {
    if (value[i] === '(') depth += 1;
    if (value[i] === ')') depth -= 1;
    if (value[i] === ',' && depth === 0) {
      parts.push(value.slice(start, i).trim());
      start = i + 1;
    }
  }
  return [...parts, value.slice(start).trim()];
};

export const resolveColor = (raw: string, vars: Vars): Vec => {
  const value = raw.replace('!important', '').trim();
  if (value === 'white') return [1, 1, 1];
  if (value === 'black') return [0, 0, 0];
  if (/^#[0-9a-f]{6}$/i.test(value)) return [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16) / 255) as Vec;
  if (value.startsWith('var(')) {
    const name = splitArgs(value.slice(4, -1))[0];
    if (!(name in vars)) throw new Error(`Unknown color variable ${name}`);
    return resolveColor(vars[name], vars);
  }
  const oklch = value.match(/^oklch\(([\d.]+)% ([\d.]+) ([\d.]+|none)\)$/);
  if (oklch) {
    const hue = ((Number(oklch[3]) || 0) * Math.PI) / 180;
    return oklabToSrgb([Number(oklch[1]) / 100, Number(oklch[2]) * Math.cos(hue), Number(oklch[2]) * Math.sin(hue)]);
  }
  if (value.startsWith('color-mix(in oklab,')) {
    const [, first, second] = splitArgs(value.slice('color-mix('.length, -1));
    const weight = Number(first.match(/ ([\d.]+)%$/)?.[1]) / 100;
    const a = srgbToOklab(resolveColor(first.replace(/ [\d.]+%$/, ''), vars));
    const b = srgbToOklab(resolveColor(second, vars));
    return oklabToSrgb(a.map((c, i) => c * weight + b[i] * (1 - weight)) as Vec);
  }
  throw new Error(`Unsupported color ${value}`);
};

const luminance = (rgb: Vec) => {
  const [r, g, b] = rgb.map(toLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrastRatio = (a: Vec, b: Vec): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const readVars = (css: string, into: Vars): Vars => {
  for (const m of css.matchAll(/(--[a-z0-9-]+):\s*([^;]+);/g)) into[m[1]] = m[2];
  return into;
};

/** Variables in effect on <html> for one mode, on top of Tailwind's own palette. */
export const readModeVars = (themeCss: string, modesCss: string, mode: ColorMode): Vars => {
  const vars = readVars(themeCss, {});
  for (const m of modesCss.matchAll(/^(html\S.*?) \{\n([\s\S]*?)\n\}/gm)) {
    const selector = m[1];
    if (selector === `html[data-color-mode="${mode}"]` || selector.endsWith('[data-color-mode="dark"])')) readVars(m[2], vars);
  }
  return vars;
};

export const findContrastFailures = (vars: Vars, mode: ColorMode): ContrastFinding[] => {
  const failures: ContrastFinding[] = [];
  const check = (text: string, surface: string, needed: number, scope: Vars = vars, label = text) => {
    const ratio = contrastRatio(resolveColor(scope[text], scope), resolveColor(scope[surface], scope));
    if (ratio < needed) failures.push({ mode, text: label, surface, ratio: Math.round(ratio * 100) / 100, needed });
  };
  const surfaces = ['--cm-shell', '--cm-surface', '--cm-muted', '--cm-raised'];
  for (const surface of surfaces) {
    for (const step of ['500', '600', '700', '800', '900', '950']) check(`--color-slate-${step}`, surface, 4.5);
    // slate-400 is placeholder / decoration ink; also the checkbox edge.
    if (surface !== '--cm-raised') check('--color-slate-400', surface, 3);
    for (const token of ['--color-text-nav', '--color-text-body', '--color-text-ink', '--color-text-nav-icon']) check(token, surface, 4.5);
  }
  for (const hue of HUES) {
    for (const step of ['600', '700', '800', '900', '950']) {
      const ink = `--color-${hue}-${step}`;
      for (const surface of [...surfaces, `--color-${hue}-50`, `--color-${hue}-100`]) check(ink, surface, 4.5);
      if (Number(step) >= 700) check(ink, `--color-${hue}-200`, 4.5);
    }
  }
  for (const swatch of ACCENT_MATRIX_SWATCHES) {
    const scope = { ...vars, '--app-accent-500': swatch.hex };
    for (const surface of [...surfaces, '--color-primary-50', '--color-primary-100', '--app-accent-subtle', '--app-accent-wash-strong']) {
      check('--app-accent-700', surface, 4.5, scope, `accent ink (${swatch.id})`);
    }
  }
  return failures;
};

export const reportContrastFailures = (repoRoot = process.cwd()): ContrastFinding[] => {
  const themeCss = fs.readFileSync(path.join(repoRoot, TAILWIND_THEME_CSS), 'utf8');
  const modesCss = buildColorModesCss(themeCss);
  return (['dim', 'dark'] as const).flatMap((mode) => findContrastFailures(readModeVars(themeCss, modesCss, mode), mode));
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const failures = reportContrastFailures();
  for (const f of failures) console.log(`${f.mode}\t${f.text}\ton ${f.surface}\t${f.ratio} < ${f.needed}`);
  console.log(`${failures.length} pair(s) below AA`);
}
