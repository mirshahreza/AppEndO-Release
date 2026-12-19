/**
 * pushBuilt and an existing remote tag: same tree is a no-op, different tree is refused.
 * A stale private-vertical/db/v0.0.55 (left by a failed build) was silently kept, so the release waited 5 min for a
 * workflow run that never started (15 Dec 2026). Uses a bare local repo; no network.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { pushBuilt } from '../src/gitTarget';
import type { ProductFile } from '../src/products';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pushbuilt-tag-'));
const bare = path.join(tmp, 'built.git');
spawnSync('git', ['init', '-q', '--bare', '-b', 'main', bare]);
const env: NodeJS.ProcessEnv = { ...process.env, APPENDO_HOME: path.join(tmp, 'home'), APPENDO_BUILT_REMOTE_DEMO: bare };
const product = { id: 'demo', target: { type: 'git-push', repo: 'example/demo-built', secretPrefix: 'DEMO' } } as unknown as ProductFile;
const stage = (name: string, body: string) => {
  const dir = path.join(tmp, name);
  fs.mkdirSync(path.join(dir, 'db'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'db', 'steps.json'), body);
  return dir;
};
const push = (stageDir: string) => pushBuilt({ product, stageDir, version: '1.0.0', part: 'db', flags: [], env });

afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

describe('pushBuilt with an existing remote tag', () => {
  it('pushes a new tag', () => {
    expect(push(stage('a', '{"v":1}')).pushed).toBe(true);
  });
  it('is a no-op when the tag already points at the same tree', () => {
    expect(push(stage('a2', '{"v":1}')).pushed).toBe(false);
  });
  it('refuses when the tag exists with a different tree, and pushes nothing', () => {
    const before = spawnSync('git', ['--git-dir', bare, 'rev-parse', 'refs/tags/demo/db/v1.0.0'], { encoding: 'utf8' }).stdout.trim();
    expect(() => push(stage('b', '{"v":2}'))).toThrow(/already in the Built repo with a different tree/);
    const after = spawnSync('git', ['--git-dir', bare, 'rev-parse', 'refs/tags/demo/db/v1.0.0'], { encoding: 'utf8' }).stdout.trim();
    expect(after).toBe(before);
  });
});
