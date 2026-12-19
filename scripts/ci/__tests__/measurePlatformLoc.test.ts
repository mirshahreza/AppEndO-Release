import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const baselinePath = path.join(repoRoot, 'scripts/ci/platform-loc-baseline.json');

describe('measure:platform-loc (#787 acceptance)', () => {
  it('reports acceptance totals matching the committed baseline', () => {
    const raw = execFileSync(process.execPath, ['scripts/measure-platform-loc.mjs'], {
      cwd: repoRoot,
      encoding: 'utf8',
    });
    const report = JSON.parse(raw) as {
      totals: {
        verticalProductSrcPhysicalLines: number;
        verticalPackAdjacentPhysicalLines: number;
        verticalServerRoutesColocatedPhysicalLines: number;
        verticalPackBuildTreePhysicalLines: number;
      };
      acceptance: {
        percentVerticalStillInMonolithSrc: number;
        targetMinPercentVerticalInPackPaths: number;
      };
    };
    const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8')) as {
      verticalProductSrcPhysicalLines: number;
      verticalPackAdjacentPhysicalLines: number;
      verticalServerRoutesColocatedPhysicalLines: number;
      verticalPackBuildTreePhysicalLines: number;
      percentVerticalStillInMonolithSrc: number;
    };

    expect(report.acceptance.targetMinPercentVerticalInPackPaths).toBe(80);
    expect(report.totals.verticalProductSrcPhysicalLines).toBe(baseline.verticalProductSrcPhysicalLines);
    expect(report.totals.verticalPackAdjacentPhysicalLines).toBe(baseline.verticalPackAdjacentPhysicalLines);
    expect(report.totals.verticalServerRoutesColocatedPhysicalLines).toBe(
      baseline.verticalServerRoutesColocatedPhysicalLines,
    );
    expect(report.totals.verticalPackBuildTreePhysicalLines).toBe(baseline.verticalPackBuildTreePhysicalLines);
    expect(report.acceptance.percentVerticalStillInMonolithSrc).toBe(baseline.percentVerticalStillInMonolithSrc);
  });
});