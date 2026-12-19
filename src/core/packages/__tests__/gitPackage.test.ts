import { describe, expect, it } from 'vitest';
import { resolvePageModule } from '../../../app/platform/resolvers';
import AdmZip from 'adm-zip';
import { validateManifest } from '../PackageManifestValidator';
import { GIT_PACKAGE_ID, GIT_PAGE_KEY } from '../gitPackage';
import {
  buildGitCultureKeys,
  buildGitManifestDraft,
  buildGitNavigationPatch,
  GIT_CULTURE_KEYS_ENTRY,
  GIT_NAV_PATCH_ENTRY,
  GIT_UI_ROUTES,
} from '../gitPackagePackRecipe';
import { navLabelKey } from '../../culture/cultureShellKeys';
import { parseNavigationPatchPayload } from '../../../server/services/package-runtime/packageNavigationPatch.service';
import { buildGitPackageZip } from '../gitPackageZip';
import studioNav from '../../../config/platform-registry/navigation/studio.json';

describe('Git workspace package recipe', () => {
  it('builds a valid pack manifest with Studio extras', () => {
    const draft = buildGitManifestDraft();
    const result = validateManifest(draft);
    expect(result.valid, result.errors.join('\n')).toBe(true);
    expect(result.manifest?.id).toBe(GIT_PACKAGE_ID);
    expect(result.manifest?.capabilities.ui_routes).toEqual([...GIT_UI_ROUTES]);
    expect(GIT_UI_ROUTES[0]?.pageKey).toBe(GIT_PAGE_KEY);
  });

  it('adds Git under the Development studio group', () => {
    const patch = buildGitNavigationPatch();
    expect(patch.heading).toBe('Development');
    expect(patch.items.map((item) => item.pageKey)).toEqual(['git']);
    expect(patch.items[0]?.routePattern).toBe('git/*');
    const parsed = parseNavigationPatchPayload(JSON.stringify(patch));
    expect(parsed?.items[0]?.auth?.allowRoles).toEqual(['ADMIN']);
  });

  it('ships English nav + git copy in culture keys', () => {
    const keys = buildGitCultureKeys();
    expect(keys[navLabelKey('git')]).toBe('Git');
    expect(keys['git.connect.title']).toBe('Git Config');
    expect(keys['git.changes.empty']).toBeTruthy();
  });

  it('does not bake Git into shipped Studio nav', () => {
    const development = studioNav.groups.find((group) => group.heading === 'Development');
    const developmentKeys = (development?.items ?? []).map((item) => item.pageKey);
    expect(developmentKeys).not.toContain('git');
  });

  it('does not register Git as a core page resolver', () => {
    expect(resolvePageModule('core:Git')).toBeNull();
  });

  it('builds a zip whose manifest validates', () => {
    const buffer = buildGitPackageZip();
    expect(buffer.length).toBeGreaterThan(100);
    const zip = new AdmZip(buffer);
    const names = zip.getEntries().map((entry) => entry.entryName.replace(/\\/g, '/'));
    expect(names).toEqual(expect.arrayContaining([
      'package.json',
      GIT_NAV_PATCH_ENTRY,
      GIT_CULTURE_KEYS_ENTRY,
      'ui/git.tsx',
    ]));
    const manifest = JSON.parse(zip.readAsText('package.json')) as {
      capabilities?: { ui_routes?: Array<{ pageKey: string }> };
    };
    expect(manifest.capabilities?.ui_routes?.map((route) => route.pageKey)).toEqual(['git']);
  });
});