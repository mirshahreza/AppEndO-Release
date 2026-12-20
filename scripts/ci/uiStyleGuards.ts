/**
 * UI style guards (#116 step 4): drift patterns from docs/standards/ui-design-system.md and
 * ui-toolbar.md, counted per file against a committed baseline that may only go down.
 *
 * - A file/pattern pair above its baseline count fails (new drift).
 * - A pair below its baseline fails too until the baseline is lowered with
 *   `npm run guards:ui-style:update`, so the baseline never hides a fix.
 * - Patterns with `zeroTolerance` have no baseline: any hit fails.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

export type UiStyleGuardPattern = {
  id: string;
  /** Why it is drift and what to use instead (shown on failure). */
  rule: string;
  regex: RegExp;
  /** File extensions scanned. */
  extensions: readonly string[];
  zeroTolerance?: boolean;
  /** Token-owner files where the literals are defined on purpose (not counted). */
  ownerFiles?: readonly string[];
};

const NEUTRAL_HUES = '(?:slate|gray|zinc|neutral|stone)';

export const UI_STYLE_GUARD_PATTERNS: readonly UiStyleGuardPattern[] = [
  {
    id: 'font-medium',
    rule: 'Weights are 400/600/700 only (ui-design-system §2): use font-normal or font-semibold.',
    regex: /\bfont-medium\b/g,
    extensions: ['.ts', '.tsx'],
  },
  {
    id: 'text-arbitrary-px',
    rule: 'One type ramp 20/16/14/12 (ui-design-system §2): use text-xl/base/sm/xs or a typographyRoles.ts class.',
    regex: /\btext-\[\d+(?:\.\d+)?px\]/g,
    extensions: ['.ts', '.tsx'],
  },
  {
    id: 'raw-hex',
    rule: 'Colors come from tokens and tiers (ui-design-system §1): no raw #rrggbb in source.',
    regex: /#[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?\b/g,
    extensions: ['.ts', '.tsx'],
  },
  {
    id: 'rounded-arbitrary',
    rule: 'Named radius only (2/4/6/8, ui-design-system §4): no rounded-[…].',
    regex: /\brounded(?:-[a-z]{1,2})?-\[/g,
    extensions: ['.ts', '.tsx'],
  },
  {
    id: 'shadow-adhoc',
    rule: 'Elevation uses the SHADOW_* constants (ui-design-system): no ad-hoc shadow-sm/md/lg/xl/2xl or shadow-[…].',
    regex: /\bshadow-(?:sm|md|lg|xl|2xl|\[)/g,
    extensions: ['.ts', '.tsx'],
  },
  {
    id: 'neutral-literal',
    rule: 'Neutral surfaces, text and borders move behind tokens for Light/Dim/Dark (#116 step 7): use a neutralTones.ts constant (TEXT_MUTED_CLASS, SURFACE_BG_CLASS, …) or a shared surfaceClasses.ts constant instead of a new literal white/black/slate/gray class.',
    regex: new RegExp(
      `\\b(?:bg|text|border(?:-[trblxyse])?|divide|ring|outline|fill|stroke|from|via|to|placeholder)-(?:white|black|${NEUTRAL_HUES}-\\d{2,3})\\b`,
      'g',
    ),
    extensions: ['.ts', '.tsx'],
    ownerFiles: ['src/shared/ui/neutralTones.ts'],
  },
  {
    id: 'raw-form-control',
    rule: 'Base Components first (AGENTS.md rule 2): no raw <input>, <textarea> or <select> outside the catalog components.',
    regex: /<(?:input|textarea|select)\b/g,
    extensions: ['.tsx'],
  },
  {
    id: 'toolbar-destructive-icon-only',
    rule: 'Destructive and finalizing actions are never icon-only (ui.toolbar.icon-only-allowlist): drop iconOnly from a destructive toolbar action.',
    regex: /\{[^{}]*(?:iconOnly:[^{}]*intent:\s*'destructive[^']*'|intent:\s*'destructive[^']*'[^{}]*iconOnly:)[^{}]*\}/g,
    extensions: ['.ts', '.tsx'],
    zeroTolerance: true,
  },
];

export const UI_STYLE_BASELINE_RELATIVE_PATH = 'scripts/ci/ui-style-baseline.txt';

const SKIP_DIRECTORIES = new Set(['__tests__', '__snapshots__', 'node_modules']);

function isScannedFile(name: string): boolean {
  return /\.(ts|tsx)$/.test(name) && !/\.(test|spec|stories)\.(ts|tsx)$/.test(name) && !name.endsWith('.d.ts');
}

function listSourceFiles(root: string): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (!SKIP_DIRECTORIES.has(entry.name)) {
          walk(path.join(dir, entry.name));
        }
      } else if (isScannedFile(entry.name)) {
        out.push(path.join(dir, entry.name));
      }
    }
  };
  walk(root);
  return out;
}

/** `pattern\tfile` → count, for every non-zero pair under `src/`. */
export function countUiStyleDrift(repoRoot: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const absolute of listSourceFiles(path.join(repoRoot, 'src'))) {
    const relative = path.relative(repoRoot, absolute).split(path.sep).join('/');
    const text = readFileSync(absolute, 'utf8');
    for (const pattern of UI_STYLE_GUARD_PATTERNS) {
      if (
        !pattern.extensions.some((extension) => relative.endsWith(extension))
        || pattern.ownerFiles?.includes(relative)
      ) {
        continue;
      }
      const hits = text.match(pattern.regex)?.length ?? 0;
      if (hits > 0) {
        counts.set(`${pattern.id}\t${relative}`, hits);
      }
    }
  }
  return counts;
}

export function parseUiStyleBaseline(text: string): Map<string, number> {
  const baseline = new Map<string, number>();
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.startsWith('#')) {
      continue;
    }
    const [id, file, count] = line.split('\t');
    if (id && file && count) {
      baseline.set(`${id}\t${file}`, Number(count));
    }
  }
  return baseline;
}

export function renderUiStyleBaseline(counts: Map<string, number>): string {
  const zero = new Set(UI_STYLE_GUARD_PATTERNS.filter((p) => p.zeroTolerance).map((p) => p.id));
  const lines = [...counts.entries()]
    .filter(([key]) => !zero.has(key.split('\t')[0]!))
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, count]) => `${key}\t${count}`);
  return [
    '# UI style drift baseline (#116 step 4): pattern<TAB>file<TAB>count. Counts may only go down.',
    '# New drift fails scripts/ci/__tests__/uiStyleGuards.test.ts. After a fix run: npm run guards:ui-style:update',
    ...lines,
    '',
  ].join('\n');
}

export type UiStyleGuardReport = {
  /** Pairs above baseline (new drift). */
  added: string[];
  /** Pairs below baseline (baseline must be lowered). */
  lowered: string[];
  totals: Record<string, { current: number; baseline: number }>;
};

export function compareUiStyleDrift(current: Map<string, number>, baseline: Map<string, number>): UiStyleGuardReport {
  const added: string[] = [];
  const lowered: string[] = [];
  const totals: UiStyleGuardReport['totals'] = {};
  for (const pattern of UI_STYLE_GUARD_PATTERNS) {
    totals[pattern.id] = { current: 0, baseline: 0 };
  }
  for (const [key, count] of current) {
    const id = key.split('\t')[0]!;
    totals[id]!.current += count;
    const allowed = baseline.get(key) ?? 0;
    if (count > allowed) {
      added.push(`${key}\t${count} > ${allowed}`);
    }
  }
  for (const [key, allowed] of baseline) {
    const id = key.split('\t')[0]!;
    if (totals[id]) {
      totals[id]!.baseline += allowed;
    }
    const count = current.get(key) ?? 0;
    if (count < allowed) {
      lowered.push(`${key}\t${count} < ${allowed}`);
    }
  }
  return { added: added.sort(), lowered: lowered.sort(), totals };
}

export function describeUiStyleRule(key: string): string {
  const id = key.split('\t')[0];
  return UI_STYLE_GUARD_PATTERNS.find((pattern) => pattern.id === id)?.rule ?? '';
}
