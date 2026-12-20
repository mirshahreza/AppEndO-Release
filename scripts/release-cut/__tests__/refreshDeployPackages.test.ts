import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { sha256File } from '../artifacts';
import {
  verticalProductLineZipSpecs,
  refreshDeployPackageDir,
  resolveCurrentDeployZips,
} from '../refreshDeployPackages';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  tempDirs.length = 0;
});

describe('refreshDeployPackages', () => {
  const versions = { 'private-vertical': '0.3.20' };

  it('names only the current versioned private-vertical zip', () => {
    expect(verticalProductLineZipSpecs(versions).map((spec) => spec.relativePath)).toEqual([
      'runtime/package-artifacts/private-vertical/private-vertical-0.3.20.zip',
    ]);
  });

  it('ignores other package versions', () => {
    expect(verticalProductLineZipSpecs({ ...versions, 'optional-product': '0.0.1' }).map((spec) => spec.packageId)).toEqual([
      'private-vertical',
    ]);
  });

  it('refuses to export when a current zip is missing', () => {
    const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'deploy-zips-'));
    tempDirs.push(repo);
    expect(() => resolveCurrentDeployZips(repo, verticalProductLineZipSpecs(versions))).toThrow(/private-vertical-0.3.20.zip/);
  });

  it('replaces packages/*.zip and hashes the copied bytes', () => {
    const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'deploy-src-'));
    const dest = fs.mkdtempSync(path.join(os.tmpdir(), 'deploy-packages-'));
    tempDirs.push(repo, dest);
    const specs = verticalProductLineZipSpecs(versions);
    for (const spec of specs) {
      const abs = path.join(repo, spec.relativePath);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, `bytes-${spec.packageId}`);
    }
    fs.writeFileSync(path.join(dest, 'private-vertical-0.3.19.zip'), 'stale');
    const copied = refreshDeployPackageDir(dest, resolveCurrentDeployZips(repo, specs));
    expect(copied.map((row) => row.fileName)).toEqual([
      'private-vertical-0.3.20.zip',
    ]);
    expect(fs.existsSync(path.join(dest, 'private-vertical-0.3.19.zip'))).toBe(false);
    for (const row of copied) {
      expect(row.sha256).toBe(sha256File(path.join(dest, row.fileName)));
      expect(fs.readFileSync(path.join(dest, row.fileName), 'utf8')).toBe(`bytes-${row.packageId}`);
    }
  });
});
