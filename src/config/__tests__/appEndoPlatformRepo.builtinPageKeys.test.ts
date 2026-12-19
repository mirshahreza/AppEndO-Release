import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  isPlatformBuiltinPageKey,
  isPlatformPackageDeliveredRegistryTarget,
  isPlatformPrivateVerticalPageKey,
  isPlatformPrivateVerticalRoutePattern,
} from '../appEndoPlatformRepo';

const SHIPPED_STUDIO_PAGE_MODULE_DIR = path.join(
  process.cwd(),
  'workspace',
  'platform-registry',
  'page-modules',
);

function readShippedStudioPageKeys(): string[] {
  return fs
    .readdirSync(SHIPPED_STUDIO_PAGE_MODULE_DIR)
    .filter((name) => name.endsWith('.json'))
    .map((name) => {
      const raw = JSON.parse(fs.readFileSync(path.join(SHIPPED_STUDIO_PAGE_MODULE_DIR, name), 'utf8')) as {
        pageKey?: string;
      };
      return raw.pageKey?.trim() ?? '';
    })
    .filter(Boolean)
    .sort();
}

describe('appEndoPlatformRepo builtin page keys', () => {
  it('does not treat shipped studio registry page keys as packaged vertical pages', () => {
    for (const pageKey of [
      'sql-console',
      'users',
      'idea-foundry',
      'server-functions',
      'platform-portals',
      'cache',
    ]) {
      expect(isPlatformPrivateVerticalPageKey(pageKey)).toBe(false);
    }
  });

  it('treats mount-relative studio routes as not packaged-vertical routes', () => {
    for (const pattern of ['sql-console', 'users', 'idea-foundry', 'data-studio/settings']) {
      expect(isPlatformPrivateVerticalRoutePattern(pattern)).toBe(false);
    }
    expect(isPlatformPrivateVerticalRoutePattern('private-vertical/members')).toBe(true);
    expect(isPlatformPrivateVerticalRoutePattern('optional-product/labels')).toBe(true);
  });

  it('still treats vertical-only keys as private vertical', () => {
    expect(isPlatformPrivateVerticalPageKey('vertical-members-all')).toBe(true);
  });

  it('treats non-builtin page keys as package-delivered registry targets on platform', () => {
    expect(isPlatformPackageDeliveredRegistryTarget('poll-polls')).toBe(true);
    expect(isPlatformPackageDeliveredRegistryTarget('shop-site-home')).toBe(true);
    expect(isPlatformPackageDeliveredRegistryTarget('sql-console')).toBe(false);
    expect(isPlatformBuiltinPageKey('sql-console')).toBe(true);
    expect(isPlatformBuiltinPageKey('package-manager')).toBe(true);
  });

  it('treats every shipped workspace studio page-module as a builtin platform page', () => {
    for (const pageKey of readShippedStudioPageKeys()) {
      expect(isPlatformBuiltinPageKey(pageKey), pageKey).toBe(true);
    }
  });
});