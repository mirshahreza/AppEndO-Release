import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { appEndOReleaseExportSkipLine, decideAppEndOReleaseExport } from '../appendoReleaseExportGate';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

describe('decideAppEndOReleaseExport', () => {
  const ready = {
    skipOss: false,
    dryRun: false,
    withRelease: true,
    hasServerBundle: true,
  };

  it('runs once only when --with-release is set and the server bundle exists', () => {
    expect(decideAppEndOReleaseExport(ready)).toEqual({ run: true, reason: 'with-release' });
    expect(appEndOReleaseExportSkipLine('with-release')).toBeNull();
  });

  it('stays off when --with-release is absent, even if a push was requested', () => {
    const decision = decideAppEndOReleaseExport({ ...ready, withRelease: false });
    expect(decision).toEqual({ run: false, reason: 'default-off' });
    expect(appEndOReleaseExportSkipLine(decision.reason)).toContain('--with-release');
  });

  it('skips dry-run, skip-oss, and a missing dist bundle', () => {
    expect(decideAppEndOReleaseExport({ ...ready, dryRun: true }).reason).toBe('dry-run');
    expect(decideAppEndOReleaseExport({ ...ready, skipOss: true }).reason).toBe('skip-oss');
    expect(decideAppEndOReleaseExport({ ...ready, hasServerBundle: false }).reason).toBe('missing-dist');
  });
});

describe('release-cut export call sites', () => {
  it('invokes the AppEndO-Release export once', () => {
    const source = fs.readFileSync(path.join(repoRoot, 'scripts/release-cut/run-release-cut.ts'), 'utf8');
    expect(source.match(/runNpmScript\('release:export-appendo-release'/g)).toHaveLength(1);
    expect(source).not.toContain('runPublicAssembleScript');
  });

  it('keeps server pull instructions out of the release skill', () => {
    const skill = fs.readFileSync(path.join(repoRoot, '.claude/skills/appendo-release-cut/SKILL.md'), 'utf8');
    expect(skill).toContain('--build-packages');
    expect(skill).toContain('--with-release');
    expect(skill).toContain('--force-ui-build');
    expect(skill).toContain('vertical-product_PACK_FORCE');
    expect(skill).not.toContain('159.89.104.22');
    expect(skill).not.toContain('github-private-vertical');
    expect(skill).not.toContain('deploy:pull-private-vertical');
  });
});
