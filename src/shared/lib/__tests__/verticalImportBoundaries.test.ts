import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { findVerticalImportViolations, isVerticalPath } from '../verticalImportBoundaries';

const BASELINE_PATH = path.resolve(process.cwd(), 'scripts/ci/vertical-import-baseline.txt');

const readBaseline = (): Set<string> =>
  new Set(
    readFileSync(BASELINE_PATH, 'utf8')
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('#')),
  );

describe('verticalImportBoundaries', () => {
  const violations = new Set(findVerticalImportViolations());
  const baseline = readBaseline();

  it('adds no core → vertical import beyond the baseline', () => {
    expect([...violations].filter((entry) => !baseline.has(entry))).toEqual([]);
  });

  it('keeps the baseline free of imports that are already cut', () => {
    expect([...baseline].filter((entry) => !violations.has(entry))).toEqual([]);
  });

  it('recognizes vertical paths', () => {
    expect(isVerticalPath('domain/vertical/verticalFamilyHousehold.ts')).toBe(true);
    expect(isVerticalPath('server/routes/optional-product.routes.ts')).toBe(true);
    expect(isVerticalPath('app/platform/optional-product/hostPage.ts')).toBe(true);
    expect(isVerticalPath('features/vertical-member-dossier/VerticalMemberDossierPage.tsx')).toBe(true);
    expect(isVerticalPath('domain/component-designer/DesignerRuntimeAppTableGrid.tsx')).toBe(false);
    expect(isVerticalPath('server/services/platform/optionalVerticalHost.ts')).toBe(false);
  });

  it('flags core → vertical imports and ignores vertical → core and tests', () => {
    const srcRoot = mkdtempSync(path.join(os.tmpdir(), 'vertical-guard-'));
    const write = (rel: string, body: string) => {
      const file = path.join(srcRoot, rel);
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, body, 'utf8');
    };
    try {
      write('core/a.ts', "import { h } from '../domain/vertical/h';\nimport { r } from '@/features/vertical-member-dossier/R';\n");
      write('domain/vertical/h.ts', "import { a } from '../../core/a';\n");
      write('core/__tests__/a.test.ts', "import { h } from '../../domain/vertical/h';\n");
      expect(findVerticalImportViolations(srcRoot)).toEqual([
        'core/a.ts: ../domain/vertical/h',
        'core/a.ts: @/features/vertical-member-dossier/R',
      ]);
    } finally {
      rmSync(srcRoot, { recursive: true, force: true });
    }
  });
});
