import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import {
  applyExportedGitFileModes,
  copyFileEnsured,
  normalizeExportedTreeModes,
  resolveLatestArtifact,
  sha256File,
} from '../artifacts';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  tempDirs.length = 0;
});

describe('resolveLatestArtifact', () => {
  it('picks newest matching zip under packages-storage/tmp', () => {
    const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'release-cut-repo-'));
    tempDirs.push(repo);
    const tmp = path.join(repo, 'packages-storage', 'tmp');
    fs.mkdirSync(tmp, { recursive: true });
    const older = path.join(tmp, 'pack-a-1.0.0.zip');
    const newer = path.join(tmp, 'pack-a-1.0.1.zip');
    fs.writeFileSync(older, 'a');
    fs.writeFileSync(newer, 'b');
    const olderTime = Date.now() - 60_000;
    fs.utimesSync(older, olderTime / 1000, olderTime / 1000);

    const found = resolveLatestArtifact(repo, 'packages-storage/tmp/pack-a-*.zip');
    expect(found).toBe(newer);
  });
});

const describeExportModesOnPosix = process.platform === 'win32' ? describe.skip : describe;

describe('export file modes', () => {
  describeExportModesOnPosix('posix stat modes', () => {
  it('writes 644 files and 755 directories and executables', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'export-mode-'));
    tempDirs.push(root);
    const nested = path.join(root, 'source', 'bin');
    fs.mkdirSync(nested, { recursive: true });
    fs.writeFileSync(path.join(nested, 'note.txt'), 'hello\n');
    fs.writeFileSync(path.join(nested, 'run.sh'), '#!/bin/sh\necho ok\n');
    fs.chmodSync(nested, 0o777);
    fs.chmodSync(path.join(nested, 'note.txt'), 0o666);
    fs.chmodSync(path.join(nested, 'run.sh'), 0o666);

    normalizeExportedTreeModes(root);

    expect(fs.statSync(root).mode & 0o777).toBe(0o755);
    expect(fs.statSync(nested).mode & 0o777).toBe(0o755);
    expect(fs.statSync(path.join(nested, 'note.txt')).mode & 0o777).toBe(0o644);
    expect(fs.statSync(path.join(nested, 'run.sh')).mode & 0o777).toBe(0o755);
  });

  it('copies a shebang script as executable and a text file as 644', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'export-copy-'));
    tempDirs.push(root);
    const script = path.join(root, 'tool.sh');
    const note = path.join(root, 'note.txt');
    fs.writeFileSync(script, '#!/bin/sh\n');
    fs.writeFileSync(note, 'plain\n');
    const destDir = path.join(root, 'out');
    copyFileEnsured(script, path.join(destDir, 'tool.sh'));
    copyFileEnsured(note, path.join(destDir, 'note.txt'));
    expect(fs.statSync(path.join(destDir, 'tool.sh')).mode & 0o777).toBe(0o755);
    expect(fs.statSync(path.join(destDir, 'note.txt')).mode & 0o777).toBe(0o644);
  });
  });

  it('records executable git index modes after add', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'export-git-'));
    tempDirs.push(root);
    expect(spawnSync('git', ['init'], { cwd: root, encoding: 'utf8' }).status).toBe(0);
    fs.writeFileSync(path.join(root, 'note.txt'), 'plain\n');
    fs.writeFileSync(path.join(root, 'run.sh'), '#!/bin/sh\necho ok\n');
    expect(spawnSync('git', ['add', '-A'], { cwd: root, encoding: 'utf8' }).status).toBe(0);
    expect(spawnSync('git', ['update-index', '--chmod=+x', '--', 'note.txt'], { cwd: root, encoding: 'utf8' }).status).toBe(0);

    applyExportedGitFileModes(root);

    const listed = spawnSync('git', ['ls-files', '-s'], { cwd: root, encoding: 'utf8' });
    expect(listed.status).toBe(0);
    expect(listed.stdout).toContain('100644');
    expect(listed.stdout).toMatch(/100644 \S+ \d+\tnote\.txt/);
    expect(listed.stdout).toMatch(/100755 \S+ \d+\trun\.sh/);
  });
});

describe('sha256File', () => {
  it('is stable for same bytes', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'release-cut-hash-'));
    tempDirs.push(dir);
    const file = path.join(dir, 'x.bin');
    fs.writeFileSync(file, 'hello');
    const a = sha256File(file);
    const b = sha256File(file);
    expect(a).toBe(b);
    expect(a.length).toBe(64);
  });
});
