import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  copyReleaseCutSourceSnapshot,
  isExcludedDeployRuntimeResidue,
  isExcludedLocalRuntimeFile,
  isExcludedSnapshotRelPath,
} from '../releaseCutSourceSnapshot';
import { assertReleaseCutSourceSnapshotSanitized } from '../releaseCutSnapshotSanitize';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  tempDirs.length = 0;
});

describe('isExcludedLocalRuntimeFile', () => {
  it('excludes operator-local runtime files at any path depth', () => {
    expect(isExcludedLocalRuntimeFile('settings.json')).toBe(true);
    expect(isExcludedLocalRuntimeFile('settings.json.abc.tmp')).toBe(true);
    expect(isExcludedLocalRuntimeFile('settings.json.clone-oss-snapshot.json')).toBe(true);
    expect(isExcludedLocalRuntimeFile('settings.json.install-backup')).toBe(true);
    expect(isExcludedLocalRuntimeFile('.env.local')).toBe(true);
    expect(isExcludedLocalRuntimeFile('.env.example')).toBe(false);
    expect(isExcludedLocalRuntimeFile('cookies.txt')).toBe(true);
    expect(isExcludedLocalRuntimeFile('tmp-api-talk-cookies.txt')).toBe(true);
    expect(isExcludedLocalRuntimeFile('workspace/tmp-api-talk-cookies.txt')).toBe(true);
    expect(isExcludedLocalRuntimeFile('deep/nested/cookies.txt')).toBe(true);
    expect(isExcludedLocalRuntimeFile('workspace/platform-registry/page-modules/settings.json')).toBe(false);
  });

  it('excludes package install-state and the package catalog index', () => {
    expect(isExcludedDeployRuntimeResidue('packages-storage/installed/private-vertical.install-state.json')).toBe(true);
    expect(isExcludedDeployRuntimeResidue('packages-storage/index.json')).toBe(true);
    expect(isExcludedDeployRuntimeResidue('packages-storage/deploy-bootstrap.json')).toBe(true);
    expect(isExcludedDeployRuntimeResidue('packages-storage/README.md')).toBe(false);
  });
});

describe('gitignore does not swallow source trees', () => {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

  const ignored = (cwd: string, rel: string): boolean => {
    const result = spawnSync('git', ['check-ignore', '-q', '--', rel], { cwd, encoding: 'utf8' });
    return result.status === 0;
  };

  it('tracks logs source and the settings page module, ignores runtime logs and root settings', () => {
    expect(ignored(repoRoot, 'src/features/logs/logsListFilter.ts')).toBe(false);
    expect(ignored(repoRoot, 'src/server/domain/logs/logsListWhere.ts')).toBe(false);
    expect(ignored(repoRoot, 'src/features/logs/not-a-log-file.txt')).toBe(false);
    expect(ignored(repoRoot, 'src/config/platform-registry/page-modules/settings.json')).toBe(false);
    expect(ignored(repoRoot, 'logs/app.txt')).toBe(true);
    expect(ignored(repoRoot, 'settings.json')).toBe(true);
  });

  it('anchors the same rules in public release gitignore templates', () => {
    const checkTemplate = (templateName: string, checks: Array<{ rel: string; ignored: boolean }>) => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rcut-gi-'));
      tempDirs.push(dir);
      fs.copyFileSync(
        path.join(repoRoot, 'scripts/release-cut/templates', templateName),
        path.join(dir, '.gitignore'),
      );
      spawnSync('git', ['init'], { cwd: dir, encoding: 'utf8' });
      for (const check of checks) {
        fs.mkdirSync(path.dirname(path.join(dir, check.rel)), { recursive: true });
        expect(ignored(dir, check.rel)).toBe(check.ignored);
      }
    };

    checkTemplate('clone-source.gitignore', [
      { rel: 'settings.json', ignored: true },
      { rel: 'deploy.bootstrap.local.json', ignored: true },
      { rel: 'settings.json.clone-oss-snapshot.json', ignored: true },
      { rel: 'logs/app.txt', ignored: true },
      { rel: 'src/features/logs/logsListFilter.ts', ignored: false },
      { rel: 'src/config/platform-registry/page-modules/settings.json', ignored: false },
    ]);
    checkTemplate('clone-repo-root.gitignore', [
      { rel: 'settings.json', ignored: true },
      { rel: 'deploy.bootstrap.local.json', ignored: true },
      { rel: 'source/settings.json.clone-oss-snapshot.json', ignored: true },
      { rel: 'logs/app.txt', ignored: true },
      { rel: 'source/logs/app.txt', ignored: true },
      { rel: 'source/src/features/logs/logsListFilter.ts', ignored: false },
      { rel: 'source/src/config/platform-registry/page-modules/settings.json', ignored: false },
    ]);
  });
});

describe('isExcludedSnapshotRelPath', () => {
  it('drops dev-only trees and server sourcemaps from snapshots', () => {
    expect(isExcludedSnapshotRelPath('personal-pictures/seed.jpg')).toBe(false);
    expect(isExcludedSnapshotRelPath('workspace/feedback-attachments/x.bin')).toBe(true);
    expect(isExcludedSnapshotRelPath('workspace/qa-artifacts/a.png')).toBe(true);
    expect(isExcludedSnapshotRelPath('workspace/ui-visual-pass/progress.json')).toBe(true);
    expect(isExcludedSnapshotRelPath('workspace/ui-responsive-pass/out.json')).toBe(true);
    expect(isExcludedSnapshotRelPath('stats.html')).toBe(true);
    expect(isExcludedSnapshotRelPath('dist/server.cjs.map')).toBe(true);
    expect(isExcludedSnapshotRelPath('src/keep.ts')).toBe(false);
  });
});

describe('copyReleaseCutSourceSnapshot', () => {
  it('omits settings.json and emits clone profile artifacts', () => {
    const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'rcut-src-'));
    const destRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'rcut-dest-'));
    tempDirs.push(repoRoot, destRoot);

    fs.writeFileSync(path.join(repoRoot, 'settings.json'), '{"secret":true}', 'utf8');
    fs.writeFileSync(path.join(repoRoot, 'settings.json.deadbeef.tmp'), 'x', 'utf8');
    fs.writeFileSync(path.join(repoRoot, 'marker.txt'), 'ok', 'utf8');
    fs.mkdirSync(path.join(repoRoot, 'src'), { recursive: true });
    fs.writeFileSync(path.join(repoRoot, 'src', 'keep.ts'), 'export {}', 'utf8');
    fs.mkdirSync(path.join(repoRoot, 'packages-storage', 'installed'), { recursive: true });
    fs.writeFileSync(
      path.join(repoRoot, 'packages-storage', 'installed', 'private-vertical.install-state.json'),
      '{"status":"installed"}\n',
      'utf8',
    );
    fs.writeFileSync(path.join(repoRoot, 'packages-storage', 'index.json'), '{"packages":[]}\n', 'utf8');
    fs.mkdirSync(path.join(repoRoot, 'personal-pictures'), { recursive: true });
    fs.writeFileSync(path.join(repoRoot, 'personal-pictures', 'avatar.jpg'), 'jpg', 'utf8');
    fs.mkdirSync(path.join(repoRoot, 'workspace', 'qa-artifacts'), { recursive: true });
    fs.writeFileSync(path.join(repoRoot, 'workspace', 'qa-artifacts', 'shot.png'), 'png', 'utf8');
    fs.writeFileSync(path.join(repoRoot, 'local-only.txt'), 'untracked', 'utf8');

    spawnSync('git', ['init'], { cwd: repoRoot, encoding: 'utf8' });
    spawnSync('git', ['add', 'marker.txt', 'src', 'packages-storage', 'personal-pictures', 'workspace'], {
      cwd: repoRoot,
      encoding: 'utf8',
    });
    spawnSync('git', ['add', 'settings.json', 'settings.json.deadbeef.tmp'], { cwd: repoRoot, encoding: 'utf8' });

    copyReleaseCutSourceSnapshot({
      repoRoot,
      destRoot,
      mode: 'full',
      cloneProfileId: 'private-vertical',
      sourceReadmeLines: ['test readme'],
    });

    const sourceRoot = path.join(destRoot, 'source');
    expect(fs.existsSync(path.join(sourceRoot, 'settings.json'))).toBe(false);
    expect(fs.existsSync(path.join(sourceRoot, 'marker.txt'))).toBe(true);
    expect(fs.existsSync(path.join(sourceRoot, 'local-only.txt'))).toBe(false);
    expect(fs.existsSync(path.join(sourceRoot, 'personal-pictures', 'avatar.jpg'))).toBe(true);
    expect(fs.existsSync(path.join(sourceRoot, 'workspace', 'qa-artifacts', 'shot.png'))).toBe(false);
    expect(fs.existsSync(path.join(sourceRoot, 'packages-storage', 'installed', 'private-vertical.install-state.json'))).toBe(false);
    expect(fs.existsSync(path.join(sourceRoot, 'packages-storage', 'index.json'))).toBe(false);
    expect(fs.existsSync(path.join(sourceRoot, 'settings.recommended.json'))).toBe(true);
    expect(fs.existsSync(path.join(sourceRoot, 'CLONE_PROFILE.md'))).toBe(true);
    expect(fs.existsSync(path.join(sourceRoot, 'CLONE_PROFILE.json'))).toBe(true);
    expect(fs.existsSync(path.join(sourceRoot, '.gitignore'))).toBe(true);
    expect(fs.existsSync(path.join(destRoot, '.gitignore'))).toBe(true);

    const recommended = JSON.parse(fs.readFileSync(path.join(sourceRoot, 'settings.recommended.json'), 'utf8')) as {
      database: { url: string };
      runtime: { port: number };
    };
    expect(recommended.database.url).toContain('AppEndOrivateVertical');
    expect(recommended.runtime.port).toBe(3200);

    assertReleaseCutSourceSnapshotSanitized(sourceRoot);
  });
});
