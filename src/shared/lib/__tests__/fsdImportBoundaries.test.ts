import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { findFsdBoundaryViolations } from '../fsdImportBoundaries';

const BASELINE_PATH = path.resolve(process.cwd(), 'scripts/ci/fsd-import-baseline.txt');

function readBaseline(): Set<string> {
  return new Set(
    readFileSync(BASELINE_PATH, 'utf8')
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('#')),
  );
}

describe('fsdImportBoundaries', () => {
  const violations = new Set(findFsdBoundaryViolations());
  const baseline = readBaseline();

  it('adds no FSD import-graph violation beyond the baseline', () => {
    const added = [...violations].filter((entry) => !baseline.has(entry));
    expect(added).toEqual([]);
  });

  it('keeps the baseline free of violations that are already fixed', () => {
    const fixed = [...baseline].filter((entry) => !violations.has(entry));
    expect(fixed).toEqual([]);
  });

  it('detects alias and relative imports across layers and slices', () => {
    const srcRoot = mkdtempSync(path.join(os.tmpdir(), 'fsd-guard-'));
    const write = (rel: string, body: string) => {
      const file = path.join(srcRoot, rel);
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, body, 'utf8');
    };
    try {
      write('features/a/A.tsx', "import { B } from '../b/B';\nimport { P } from '@/pages/P';\nimport { own } from './own';\n");
      write('features/a/own.ts', "export const own = 1;\n");
      write('features/b/B.tsx', "import { S } from '@/shared/S';\n");
      write('shared/S.ts', "import { A } from '@/features/a/A';\n");
      write('shared/__tests__/S.test.ts', "import { A } from '@/features/a/A';\n");
      write('widgets/w/W.tsx', "import { A } from '@/features/a/A';\nimport { B } from '../../features/b/B';\nimport { P } from '@/pages/P';\n");
      write('features/b/useW.ts', "import { W } from '../../widgets/w/W';\n");
      write('shared/T.ts', "import { W } from '@/widgets/w/W';\n");
      expect(findFsdBoundaryViolations(srcRoot).sort()).toEqual([
        'features/a/A.tsx: ../b/B (features/a must not import features/b)',
        'features/a/A.tsx: @/pages/P (features/ must not import pages/)',
        'features/b/useW.ts: ../../widgets/w/W (features/ must not import widgets/)',
        'shared/S.ts: @/features/a/A (shared/ must not import features/)',
        'shared/T.ts: @/widgets/w/W (shared/ must not import widgets/)',
        'widgets/w/W.tsx: @/pages/P (widgets/ must not import pages/)',
      ]);
    } finally {
      rmSync(srcRoot, { recursive: true, force: true });
    }
  });
});
