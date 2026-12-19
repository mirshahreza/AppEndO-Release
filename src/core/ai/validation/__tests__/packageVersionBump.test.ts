import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ChangeSet } from '../../../../shared/api/contracts/ai/agentTypes';
import { addPackageVersionBumps, validatePackageVersionBumps } from '../packageVersionBump';
import { readManifestVersionFromContent } from '../../tools/endoWriteScope';

const patch = (path: string, content = 'x\n'): ChangeSet => ({ id: `cs-${path}`, kind: 'file_patch', title: path, path, content });

/** The platform tree ships no package EndO may write, so the bump runs on a small fixture repo. */
let fixtureRoot = '';

beforeAll(() => {
  fixtureRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'package-bump-'));
  fs.mkdirSync(path.join(fixtureRoot, 'packages', 'demo'), { recursive: true });
  fs.writeFileSync(path.join(fixtureRoot, 'packages', 'demo', 'package.appendo.json'), '{\n  "id": "demo",\n  "version": "0.1.0"\n}\n', 'utf8');
  vi.spyOn(process, 'cwd').mockReturnValue(fixtureRoot);
});

afterAll(() => {
  vi.restoreAllMocks();
  fs.rmSync(fixtureRoot, { recursive: true, force: true });
});

describe('package version bump (#201)', () => {
  it('adds a patch bump of the touched package manifest', () => {
    const result = addPackageVersionBumps([patch('packages/demo/ui/home.tsx')]);
    const manifest = result.find((changeSet) => changeSet.kind === 'file_patch' && changeSet.path === 'packages/demo/package.appendo.json');
    expect(manifest).toBeDefined();
    if (manifest?.kind !== 'file_patch') return;
    const before = readManifestVersionFromContent(manifest.beforeContent ?? '');
    const after = readManifestVersionFromContent(manifest.content);
    expect(before).toBeTruthy();
    expect(after).not.toBe(before);
    expect(validatePackageVersionBumps(result)).toEqual([]);
  });

  it('flags a package change without a bump', () => {
    expect(validatePackageVersionBumps([patch('packages/demo/notes.md')]).length).toBe(1);
  });

  it('does not bump for products or workspace content', () => {
    const input = [patch('products/demo.md'), patch('workspace/designer/x.json')];
    expect(addPackageVersionBumps(input)).toHaveLength(2);
  });
});
