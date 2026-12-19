import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it } from 'vitest';
import { resolvePackageUiSrcRoot, usePackageUiSrcRoot } from '../packageUiModuleCompile.service';

describe('resolvePackageUiSrcRoot', () => {
  it('uses source/src when the release root has no src directory', () => {
    const releaseRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pkg-ui-src-root-'));
    fs.mkdirSync(path.join(releaseRoot, 'source', 'src', 'features'), { recursive: true });
    expect(resolvePackageUiSrcRoot(releaseRoot)).toBe(path.join(releaseRoot, 'source', 'src'));
    fs.rmSync(releaseRoot, { recursive: true, force: true });
  });

  it('prefers an explicit src root over the release layout', () => {
    const releaseRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'pkg-ui-src-override-'));
    const override = path.join(releaseRoot, 'custom-src');
    fs.mkdirSync(path.join(override, 'features'), { recursive: true });
    usePackageUiSrcRoot(override);
    try {
      expect(resolvePackageUiSrcRoot(releaseRoot)).toBe(override);
    } finally {
      usePackageUiSrcRoot(undefined);
      fs.rmSync(releaseRoot, { recursive: true, force: true });
    }
  });
});

describe('packageUiModuleCompile alias imports', () => {
  let tmpDir = '';

  afterEach(() => {
    if (tmpDir) {
      fs.rmSync(tmpDir, { recursive: true, force: true });
      tmpDir = '';
    }
    delete (globalThis as { __APPENDO_PACKAGE_RUNTIME__?: unknown }).__APPENDO_PACKAGE_RUNTIME__;
  });

  it('bundles designer TSX that uses @/ path aliases', async () => {
    const React = await import('react');
    const ReactJSXRuntime = await import('react/jsx-runtime');
    const ReactRouterDOM = await import('react-router-dom');
    const HeroUIReact = await import('@heroui/react');
    globalThis.__APPENDO_PACKAGE_RUNTIME__ = { React, ReactJSXRuntime, ReactRouterDOM, HeroUIReact, AppInternalModules: {} };

    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pkg-ui-alias-'));
    const entryPath = path.join(tmpDir, 'widget.tsx');
    fs.writeFileSync(
      entryPath,
      `import { UiSelect } from '@/shared/ui/HeroFieldControls';\nexport default function Widget() { return <UiSelect aria-label="demo" />; }\n`,
    );

    const { compilePackageUiModuleFile } = await import('../packageUiModuleCompile.service');
    const compiled = await compilePackageUiModuleFile(entryPath, fs.statSync(entryPath).mtimeMs);
    expect(compiled).toContain('export');
    expect(compiled).toMatch(/export\s*\{[^}]*\bdefault\b[^}]*\}/);
  });
});
