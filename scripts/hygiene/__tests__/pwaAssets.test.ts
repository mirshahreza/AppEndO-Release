import { describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs script without types
import { PWA_ICON_FILES, pwaIconsToWrite } from '../../pwa-assets.mjs';

describe('pwa:assets', () => {
  it('leaves committed icons alone (build:app ran the generator over them and churned them)', () => {
    expect(pwaIconsToWrite(new Set(PWA_ICON_FILES))).toEqual([]);
  });

  it('writes only missing icons, or all with --force', () => {
    const present = new Set(PWA_ICON_FILES.filter((name: string) => name !== 'favicon.ico'));
    expect(pwaIconsToWrite(present)).toEqual(['favicon.ico']);
    expect(pwaIconsToWrite(new Set(PWA_ICON_FILES), { force: true })).toEqual(PWA_ICON_FILES);
  });

  it('runs from build-app on a full UI build', async () => {
    const fs = await import('node:fs');
    const scripts = JSON.parse(fs.readFileSync('package.json', 'utf8')).scripts;
    expect(scripts['pwa:assets']).toBe('node scripts/pwa-assets.mjs');
    expect(scripts['build:app']).toBe('node --import tsx scripts/build-app.ts');
    const buildAppSource = fs.readFileSync('scripts/build-app.ts', 'utf8');
    expect(buildAppSource).toContain("runNodeScript('scripts/pwa-assets.mjs')");
  });
});