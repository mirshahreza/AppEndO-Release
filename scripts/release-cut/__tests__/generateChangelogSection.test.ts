import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildChangelogSectionBody, prependChangelogSection } from '../generateChangelogSection';

const tempRoots: string[] = [];

afterEach(() => {
  for (const root of tempRoots.splice(0)) {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

function initGitRepo(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-changelog-'));
  tempRoots.push(root);
  const run = (args: string[]) => {
    const child = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
    if (child.status !== 0) {
      throw new Error(`git ${args.join(' ')}: ${child.stderr}`);
    }
  };
  run(['init']);
  run(['config', 'user.email', 'test@appendo.dev']);
  run(['config', 'user.name', 'Test']);
  fs.writeFileSync(path.join(root, 'README.md'), 'readme\n');
  run(['add', 'README.md']);
  run(['commit', '-m', 'feat: initial readme']);
  run(['tag', '-a', 'release/v0.0.1', '-m', 'r1']);
  fs.appendFileSync(path.join(root, 'README.md'), '\nmore\n');
  run(['add', 'README.md']);
  run(['commit', '-m', 'fix: patch readme']);
  return root;
}

describe('generateChangelogSection', () => {
  it('builds categorized bullets from commits since prior tag', () => {
    const root = initGitRepo();
    const body = buildChangelogSectionBody(root, 'release/v0.0.1', 'HEAD');
    expect(body).toContain('### Fixed');
    expect(body).toContain('Patch readme');
  });

  it('prepends a new changelog section without duplicating version', () => {
    const root = initGitRepo();
    const changelogPath = path.join(root, 'CHANGELOG.md');
    fs.writeFileSync(changelogPath, '# Changelog\n\n## [0.0.1] - 2026-01-01\n\n### Added\n\n- Old\n');
    prependChangelogSection(changelogPath, '0.0.2', '### Changed\n\n- New item\n');
    const text = fs.readFileSync(changelogPath, 'utf8');
    expect(text).toContain('## [0.0.2]');
    expect(text).toContain('New item');
    expect(text).toContain('## [0.0.1]');
    prependChangelogSection(changelogPath, '0.0.2', '### Changed\n\n- Duplicate\n');
    expect(fs.readFileSync(changelogPath, 'utf8').match(/## \[0\.0\.2\]/g)).toHaveLength(1);
  });
});