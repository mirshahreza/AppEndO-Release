import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  compareUiStyleDrift,
  countUiStyleDrift,
  describeUiStyleRule,
  parseUiStyleBaseline,
  UI_STYLE_BASELINE_RELATIVE_PATH,
  UI_STYLE_GUARD_PATTERNS,
} from '../uiStyleGuards';

const repoRoot = process.cwd();

describe('UI style guards (#116 step 4)', () => {
  const current = countUiStyleDrift(repoRoot);
  const baseline = parseUiStyleBaseline(
    readFileSync(path.join(repoRoot, UI_STYLE_BASELINE_RELATIVE_PATH), 'utf8'),
  );
  const report = compareUiStyleDrift(current, baseline);

  it('adds no UI style drift beyond the baseline', () => {
    const explained = report.added.map((line) => `${line}  — ${describeUiStyleRule(line)}`);
    expect(explained).toEqual([]);
  });

  it('does not count the neutral tone owner file', () => {
    expect(readFileSync(path.join(repoRoot, 'src/shared/ui/neutralTones.ts'), 'utf8')).toMatch(/text-slate-500/);
    expect(current.has('neutral-literal\tsrc/shared/ui/neutralTones.ts')).toBe(false);
  });

  it('keeps the baseline lowered after fixes (run npm run guards:ui-style:update)', () => {
    expect(report.lowered).toEqual([]);
  });
});

describe('UI style guard patterns', () => {
  const count = (id: string, text: string) => {
    const pattern = UI_STYLE_GUARD_PATTERNS.find((entry) => entry.id === id)!;
    return text.match(pattern.regex)?.length ?? 0;
  };

  it('matches the drift each pattern names', () => {
    expect(count('font-medium', 'a font-medium b')).toBe(1);
    expect(count('text-arbitrary-px', 'text-[11px] text-[10.5px] text-xs')).toBe(2);
    expect(count('raw-hex', "color: '#0f766e', bg '#0f766e80', id '#abc'")).toBe(2);
    expect(count('rounded-arbitrary', 'rounded-[10px] rounded-tl-[3px] rounded-md')).toBe(2);
    expect(count('shadow-adhoc', 'shadow-md shadow-[0_1px] shadow-none')).toBe(2);
    expect(count('neutral-literal', 'bg-white hover:text-slate-700 border-b-gray-200 text-teal-700')).toBe(3);
    expect(count('raw-form-control', '<input type="text" /> <AppInput /> <select>')).toBe(2);
  });

  it('flags a destructive toolbar action that is icon-only', () => {
    expect(count('toolbar-destructive-icon-only', "{ id: 'x', intent: 'destructive', iconOnly: 'close' }")).toBe(1);
    expect(count('toolbar-destructive-icon-only', "{ id: 'x', iconOnly: 'copy', intent: 'destructive-soft' }")).toBe(1);
    expect(count('toolbar-destructive-icon-only', "{ id: 'x', intent: 'secondary', iconOnly: 'copy' }")).toBe(0);
  });
});
