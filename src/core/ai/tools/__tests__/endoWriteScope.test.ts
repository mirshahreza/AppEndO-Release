import fs from 'fs';
import os from 'os';
import path from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IS_APPENDO_PLATFORM_REPO } from '../../../../config/appEndoPlatformRepo';
import {
  bumpPatchVersion,
  isPlatformCorePath,
  resetEndoPackageScopeCache,
  resolveEndoWriteTarget,
} from '../endoWriteScope';

/** #201 hard rule — EndO must never be able to modify the platform core. */
describe('resolveEndoWriteTarget (#201 hard rule)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    resetEndoPackageScopeCache();
  });

  it.each([
    'src/core/ai/agent/AgentOrchestrator.ts',
    'src/core/ai/tools/endoWriteScope.ts',
    'src/server/services/ai/changeSet.service.ts',
    'src/components/EndoPanel.tsx',
    'src/features/users/index.ts',
    'src/shared/ui/AppButton.tsx',
    'scripts/ci/run-local.sh',
    'package.json',
    'AGENTS.md',
    '.github/workflows/ci.yml',
    'tools/appendo-cli/index.ts',
  ])('refuses platform core path %s', (relativePath) => {
    const target = resolveEndoWriteTarget(relativePath);
    expect(target.ok).toBe(false);
    if (!target.ok) expect(['core', 'denied']).toContain(target.reason);
  });

  it.each(['.env', 'packages/demo/settings.json', 'packages/demo/secrets/key.pem', '../outside.ts', '/etc/passwd', 'packages/demo/../../src/core/x.ts'])(
    'refuses secret or invalid path %s',
    (relativePath) => {
      expect(resolveEndoWriteTarget(relativePath).ok).toBe(false);
    },
  );

  it('allows package-owned code from manifest sources', () => {
    expect(resolveEndoWriteTarget('src/features/vertical-member-dossier/ui/X.tsx').ok).toBe(false);
    expect(resolveEndoWriteTarget('src/features/demo-site/index.ts').ok).toBe(false);
    expect(resolveEndoWriteTarget('packages/demo/ui/home.tsx')).toMatchObject({ ok: true, area: 'package', packageId: 'demo' });
    expect(resolveEndoWriteTarget('packages/optional-product/package.appendo.json').ok).toBe(false);
  });

  it('allows a brand-new package folder, products and workspace content; plans/ is core', () => {
    const newPack = resolveEndoWriteTarget('packages/new-pack/package.appendo.json');
    if (IS_APPENDO_PLATFORM_REPO) {
      expect(newPack.ok).toBe(false);
    } else {
      expect(newPack).toMatchObject({ ok: true, area: 'package', packageId: 'new-pack' });
    }
    expect(resolveEndoWriteTarget('products/appendo-public.product.json')).toMatchObject({ ok: true, area: 'products' });
    expect(resolveEndoWriteTarget('workspace/server-functions/math/sum.json')).toMatchObject({ ok: true, area: 'workspace' });
    expect(resolveEndoWriteTarget('plans/packages/demo/next.md')).toMatchObject({ ok: false, reason: 'core' });
  });

  it('a package manifest that claims a core path cannot open the core', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'endo-scope-'));
    fs.mkdirSync(path.join(root, 'packages/evil'), { recursive: true });
    fs.writeFileSync(path.join(root, 'packages/evil/package.appendo.json'), JSON.stringify({
      id: 'evil',
      version: '1.0.0',
      sources: ['src/core/**', 'src/server/services/**', '**'],
    }));
    vi.spyOn(process, 'cwd').mockReturnValue(root);
    resetEndoPackageScopeCache();
    expect(resolveEndoWriteTarget('src/core/ai/constants.ts').ok).toBe(false);
    expect(resolveEndoWriteTarget('src/server/services/ai/changeSet.service.ts').ok).toBe(false);
    expect(resolveEndoWriteTarget('package.json').ok).toBe(false);
    fs.rmSync(root, { recursive: true, force: true });
  });

  it('treats every root file as core', () => {
    expect(isPlatformCorePath('tsconfig.json')).toBe(true);
    expect(isPlatformCorePath('vite.config.ts')).toBe(true);
  });

  it('bumps the patch version', () => {
    expect(bumpPatchVersion('1.3.9')).toBe('1.3.10');
    expect(bumpPatchVersion('0.3.34-beta')).toBe('0.3.35');
  });
});
