import { describe, expect, it } from 'vitest';
import {
  buildNoTestsKnipConfig,
  findOrphanScripts,
  partitionProtected,
  protectedReason,
  renderDeadCodeReport,
  splitTestOnlyFiles,
  summarizeKnipIssues,
} from '../deadCodeReport.lib.mjs';

describe('protectedReason', () => {
  it.each([
    ['scripts/vertical-etl/run-etl-full.ts', 'private-vertical ETL'],
    ['src/features/vertical-etl-console/VerticalEtlConsolePage.tsx', 'private-vertical ETL'],
    ['src/domain/vertical/verticalEtlLegacyEdgeSql.ts', 'private-vertical ETL'],
    ['scripts/vertical-phase1/legacy-members.sql', 'legacy reader'],
    ['src/server/domain/vertical/routes/verticalMemberDirectory/verticalLegacyMemberEnrichment.service.ts', 'legacy reader'],
    ['src/server/legacy/membersV2Client.ts', 'legacy MembersV2'],
    ['scripts/vertical-phase2/phase2-rollback.ts', 'rollback'],
    ['scripts/archive/old-seed.ts', 'archive'],
  ])('protects %s', (file, reason) => {
    expect(protectedReason(file)).toBe(reason);
  });

  it.each([
    'src/shared/lib/biomedEkgWaveform.ts',
    'src/features/user-messages/components/MyMessagesWorkspace.tsx',
    'src/shared/lib/settleTimer.ts',
    'scripts/extension-db/install/shop-package-schema.sqlserver.sql',
  ])('does not protect %s', (file) => {
    expect(protectedReason(file)).toBeNull();
  });
});

describe('buildNoTestsKnipConfig', () => {
  it('hides test files and keeps the original entries', () => {
    const config = buildNoTestsKnipConfig({ entry: ['src/main.tsx'], project: ['src/**/*.ts'], ignore: ['x/**'] });
    expect(config.entry[0]).toBe('src/main.tsx');
    expect(config.entry).toContain('!**/__tests__/**');
    expect(config.project).toContain('!**/*.test.{ts,tsx}');
    expect(config.ignore).toEqual(['x/**']);
    expect(config.vitest).toBe(false);
  });
});

describe('splitTestOnlyFiles', () => {
  it('returns files unused only once tests are hidden, with test infrastructure apart', () => {
    const result = splitTestOnlyFiles(
      ['src/a.ts'],
      ['src/a.ts', 'src/b.ts', 'src/server/test/authE2eTestHarness.ts', 'src/test/mocks/pwa.ts'],
    );
    expect(result.testOnly).toEqual(['src/b.ts']);
    expect(result.testInfrastructure).toEqual(['src/server/test/authE2eTestHarness.ts', 'src/test/mocks/pwa.ts']);
  });
});

describe('findOrphanScripts', () => {
  it('flags a script that no other file names', () => {
    const corpus = new Map([
      ['package.json', '{"scripts":{"a":"tsx scripts/used-one.ts"}}'],
      ['scripts/used-one.ts', "import './helper';"],
      ['scripts/helper.ts', 'export const x = 1;'],
      ['scripts/lonely.ts', 'const lonely = 1;'],
      ['scripts/hygiene/report.mjs', "import { x } from './report.lib.mjs';"],
      ['scripts/hygiene/report.lib.mjs', 'export const x = 1;'],
    ]);
    expect(findOrphanScripts(['scripts/used-one.ts', 'scripts/helper.ts', 'scripts/lonely.ts', 'scripts/hygiene/report.lib.mjs'], corpus)).toEqual([
      'scripts/lonely.ts',
    ]);
  });
});

describe('summarizeKnipIssues and partitionProtected', () => {
  it('counts exports, types and dependencies', () => {
    const summary = summarizeKnipIssues({
      issues: [
        { file: 'src/shared/api/a.ts', exports: [{ name: 'x' }], types: [{ name: 'T' }, { name: 'U' }] },
        { file: 'package.json', devDependencies: [{ name: '@types/adm-zip' }] },
      ],
    });
    expect(summary.exportCount).toBe(1);
    expect(summary.typeCount).toBe(2);
    expect(summary.unusedDependencies).toEqual(['@types/adm-zip (devDependencies)']);
  });

  it('keeps protected paths out of the candidates and the report says so', () => {
    const unused = partitionProtected(['src/a.ts', 'scripts/vertical-etl/x.ts']);
    expect(unused.candidates).toEqual(['src/a.ts']);
    const markdown = renderDeadCodeReport({
      date: '2026-12-03',
      commit: 'abc1234',
      unused,
      testOnly: { candidates: [], protectedFiles: [], testInfrastructure: [] },
      orphanScripts: { candidates: [], protectedFiles: [] },
      issues: { exportCount: 0, typeCount: 0, topAreas: [], unusedDependencies: [] },
    });
    expect(markdown).toContain('Report only: nothing was deleted.');
    expect(markdown).toContain('`scripts/vertical-etl/x.ts` — private-vertical ETL');
  });
});
