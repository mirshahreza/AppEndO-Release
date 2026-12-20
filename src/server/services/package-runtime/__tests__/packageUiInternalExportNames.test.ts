import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  PACKAGE_UI_INTERNAL_EXPORTS_FILE,
  readShippedPackageUiInternalExportNames,
  resolvePackageUiInternalExportNames,
} from '../packageUiModuleCompile.service';

describe('package UI surface export names (#111)', () => {
  it('reads names from source in a checkout, else the names shipped beside the server bundle', () => {
    const fromSource = resolvePackageUiInternalExportNames(
      '@/core/culture/CultureContext',
      { sourceFile: 'src/core/culture/CultureContext.tsx', fallback: [] },
      {},
    );
    expect(fromSource).toContain('useCulture');

    const shipped = resolvePackageUiInternalExportNames(
      '@/not/here',
      { sourceFile: 'src/not/here.ts', fallback: ['extra'] },
      { '@/not/here': ['b', 'a'] },
    );
    expect(shipped).toEqual(['a', 'b', 'extra']);
  });

  it('finds the shipped file in cwd/dist or beside the running server bundle', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-exports-'));
    const distDir = path.join(root, 'pkg', 'node_modules', '@appendo', 'platform', 'dist');
    fs.mkdirSync(distDir, { recursive: true });
    fs.writeFileSync(path.join(distDir, PACKAGE_UI_INTERNAL_EXPORTS_FILE), JSON.stringify({ '@/x': ['y'] }));
    const cwd = path.join(root, 'pkg', '.runtime');
    fs.mkdirSync(cwd);
    expect(readShippedPackageUiInternalExportNames(cwd, path.join(distDir, 'server.cjs'))).toEqual({ '@/x': ['y'] });
    expect(readShippedPackageUiInternalExportNames(cwd, undefined)).toEqual({});
    fs.rmSync(root, { recursive: true, force: true });
  });
});
