import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { removeDirectoryLink } from '../directoryLink';

const created: string[] = [];

afterEach(() => {
  for (const dir of created.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('#31 directoryLink.removeDirectoryLink', () => {
  it('removes a junction to a directory and leaves the target untouched', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'endo-eval-link-'));
    created.push(root);
    const target = path.join(root, 'target');
    fs.mkdirSync(path.join(target, 'pkg'), { recursive: true });
    fs.writeFileSync(path.join(target, 'pkg', 'index.js'), 'module.exports = 1;\n');
    const link = path.join(root, 'worktree', 'node_modules');
    fs.mkdirSync(path.dirname(link));
    fs.symlinkSync(target, link, 'junction');

    removeDirectoryLink(link);

    expect(fs.existsSync(link)).toBe(false);
    expect(fs.readFileSync(path.join(target, 'pkg', 'index.js'), 'utf8')).toContain('module.exports');
    // Deleting the worktree now cannot reach the target.
    fs.rmSync(path.join(root, 'worktree'), { recursive: true, force: true });
    expect(fs.existsSync(path.join(target, 'pkg', 'index.js'))).toBe(true);
  });

  it('does nothing when the path is not a link', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'endo-eval-link-'));
    created.push(root);
    const plain = path.join(root, 'node_modules');
    fs.mkdirSync(plain);
    removeDirectoryLink(plain);
    removeDirectoryLink(path.join(root, 'missing'));
    expect(fs.existsSync(plain)).toBe(true);
  });
});
