import { navLabelKey } from '../culture/cultureShellKeys';
import { TRANSLATION_BASE_EN } from '../culture/translations/baseEn';
import usCultureBundle from '../system-extensions/culture-packs/us/bundle';
import {
  GIT_PACKAGE_ID,
  GIT_PACKAGE_NAME,
  GIT_PACKAGE_VERSION,
  GIT_PAGE_KEY,
} from './gitPackage';

export const GIT_NAV_HEADING = 'Development';
export const GIT_NAV_PATCH_ENTRY = 'platform/navigation-patches/studio.json';
export const GIT_CULTURE_KEYS_ENTRY = 'culture/keys.json';

export const GIT_NAV_AUTH = {
  accessMode: 'specific' as const,
  allowRoles: ['ADMIN'],
  allowUsers: [] as string[],
  denyRoles: [] as string[],
  denyUsers: [] as string[],
};

export const GIT_UI_ROUTES = [
  {
    pageKey: GIT_PAGE_KEY,
    entry: 'ui/git.tsx',
    suggestedRoutePattern: 'git/*',
    suggestedMountId: 'studio',
  },
] as const;

export function buildGitUiSourceFiles(): Array<{ entry: string; source: string }> {
  return [
    {
      entry: 'ui/git.tsx',
      source: "export { GitPage as default } from '@git-workspace/features/git/GitPage';\n",
    },
  ];
}

export function buildGitNavigationPatch(): {
  navigationId: string;
  heading: string;
  headingOrder: number;
  items: Array<{
    pageKey: string;
    label: string;
    icon: string;
    iconColor: string;
    description: string;
    routePattern: string;
    order: number;
    separatorBefore?: boolean;
    auth: typeof GIT_NAV_AUTH;
  }>;
} {
  return {
    navigationId: 'studio',
    heading: GIT_NAV_HEADING,
    headingOrder: 1,
    items: [
      {
        pageKey: GIT_PAGE_KEY,
        label: 'Git',
        icon: 'tabler:IconGitBranch',
        iconColor: 'text-violet-600',
        description: TRANSLATION_BASE_EN['nav.git.description'],
        routePattern: 'git/*',
        order: 10,
        separatorBefore: true,
        auth: GIT_NAV_AUTH,
      },
    ],
  };
}

export function buildGitCultureKeys(): Record<string, string> {
  const patch = buildGitNavigationPatch();
  const keys: Record<string, string> = {};
  for (const [key, value] of Object.entries(usCultureBundle)) {
    if (key.startsWith('git.')) {
      keys[key] = value;
    }
  }
  for (const item of patch.items) {
    keys[navLabelKey(item.pageKey)] = item.label;
    keys[`${navLabelKey(item.pageKey)}.description`] = item.description;
  }
  return keys;
}

export function buildGitManifestDraft(): Record<string, unknown> {
  return {
    $schemaVersion: '1.0',
    id: GIT_PACKAGE_ID,
    name: GIT_PACKAGE_NAME,
    version: GIT_PACKAGE_VERSION,
    description:
      'Browser-based Git workspace for the AppEndO server repository: stage, commit, pull, push, and GitHub OAuth.',
    createdBy: 'AppEndO',
    requiredAppVersion: '>=1.0.0',
    dependencies: [],
    libraries: [],
    capabilities: {
      apis: [],
      ui_components: [],
      ui_routes: [...GIT_UI_ROUTES],
      db_objects: [],
      mcp_servers: [],
      navigation_patches: [{ navigationId: 'studio', entry: GIT_NAV_PATCH_ENTRY }],
      culture_keys: [{ entry: GIT_CULTURE_KEYS_ENTRY }],
    },
    overridePolicy: {
      apis: 'deny',
      ui_components: 'deny',
      db_objects: 'deny',
      mcp_servers: 'deny',
    },
    integrity: {
      algorithm: 'sha256',
      artifactHash: '0'.repeat(64),
    },
  };
}