import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const repo = path.resolve(__dirname, '../../..');

/** Issue #200: publish 3 / publish 8 and their scripts are gone; `appendo release` is the only release path. */
describe('old publish lanes stay removed', () => {
  it('no npm scripts or files for publish 3 push and publish 8', () => {
    const scripts = Object.keys((JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf8')) as { scripts: Record<string, string> }).scripts);
    expect(scripts.filter((s) => /^release:(db-changes|push-appendo-private-vertical)/.test(s))).toEqual([]);
    for (const f of ['pushAppEndOVerticalProduct.ts', 'pushAppEndOVerticalProductBuilt.ts', 'run-publish-8.ts', 'publish8Etl.ts', 'publish8ConvertSteps.ts', 'preparePublish3Versions.ts']) {
      expect(fs.existsSync(path.join(repo, 'scripts', 'release-cut', f)), f).toBe(false);
    }
  });
  it('the release skill points at appendo release instead of menu 3 and 8', () => {
    const skill = fs.readFileSync(path.join(repo, '.claude', 'skills', 'appendo-release-cut', 'SKILL.md'), 'utf8');
    expect(skill).not.toMatch(/release:(db-changes|push-appendo-private-vertical)/);
    expect(skill).toContain('npm run appendo -- release vertical-product prod');
  });
});
