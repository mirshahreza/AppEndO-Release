import type { Express, NextFunction, Request, Response } from 'express';
import { buildPackagePageLoaderRef } from '../../../shared/api/contracts/package-manifest/verticalApp';
import { isPluginRuntimeEnabled } from '../../domain/package-domain/installStateRepository';
import {
  buildGitNavigationPatch,
  GIT_NAV_HEADING,
} from '../../../core/packages/gitPackagePackRecipe';
import {
  GIT_PACKAGE_ID,
  GIT_PAGE_KEY,
  isGitWorkspacePageKey,
} from '../../../core/packages/gitPackage';

export function isGitWorkspaceRuntimeEnabled(): boolean {
  return isPluginRuntimeEnabled(GIT_PACKAGE_ID);
}

export function requireGitWorkspacePackage(_req: Request, res: Response, next: NextFunction): void {
  if (!isGitWorkspaceRuntimeEnabled()) {
    res.status(404).json({ success: false, error: 'API route not found.' });
    return;
  }
  next();
}

/** Load Git package routes by a runtime specifier. `packages/git` is not in this repo. */
async function importGitPackageRoutes(specifier: string): Promise<{ mountGitRoutes: (app: Express) => void }> {
  return import(/* @vite-ignore */ specifier);
}

/** Mount Git workspace HTTP routes only when the optional package is installed (keeps git.routes out of boot when off). */
export async function mountGitWorkspaceRoutesIfInstalled(app: Express): Promise<void> {
  if (!isGitWorkspaceRuntimeEnabled()) {
    return;
  }
  const { mountGitRoutes } = await importGitPackageRoutes(
    '../../../../packages/git/workspace/server/routes/git.routes',
  );
  mountGitRoutes(app);
}

export function filterGitWorkspaceHostRowsUnlessInstalled<T extends { pageKey?: string }>(rows: T[]): T[] {
  if (isGitWorkspaceRuntimeEnabled()) {
    return rows;
  }
  return rows.filter((row) => !row.pageKey || !isGitWorkspacePageKey(row.pageKey));
}

type GitNavItem = {
  pageKey?: string;
  label?: string;
  description?: string;
  routePattern?: string;
  icon?: string;
  iconColor?: string;
  order?: number;
  separatorBefore?: boolean;
  children?: GitNavItem[];
};

type GitNavGroup = {
  heading?: string | null;
  icon?: string;
  order?: number;
  items: GitNavItem[];
};

function filterGitNavItems(items: GitNavItem[]): GitNavItem[] {
  return items.flatMap((item) => {
    if (item.pageKey && isGitWorkspacePageKey(item.pageKey)) {
      return [];
    }
    if (!item.children?.length) {
      return [item];
    }
    return [{ ...item, children: filterGitNavItems(item.children) }];
  });
}

function collectNavPageKeys(items: GitNavItem[]): Set<string> {
  const keys = new Set<string>();
  const walk = (rows: GitNavItem[]) => {
    for (const item of rows) {
      if (item.pageKey) keys.add(item.pageKey);
      if (item.children?.length) walk(item.children);
    }
  };
  walk(items);
  return keys;
}

export function applyGitWorkspaceChromeToPageModules<
  T extends {
    pageKey?: string;
    title?: string;
    loaderKind?: string;
    loaderRef?: string;
    ownerPackageId?: string | null;
    enabled?: boolean;
  },
>(rows: T[]): T[] {
  if (!isGitWorkspaceRuntimeEnabled()) {
    return rows;
  }

  const recipe = buildGitNavigationPatch().items[0];
  const packageLoaderRef = buildPackagePageLoaderRef(GIT_PACKAGE_ID, GIT_PAGE_KEY);
  return rows.map((row) => {
    if (!row.pageKey || !isGitWorkspacePageKey(row.pageKey)) {
      return row;
    }
    const withPackageLoader = {
      ...row,
      loaderKind: 'package',
      loaderRef: packageLoaderRef,
      ownerPackageId: GIT_PACKAGE_ID,
      enabled: true,
    };
    if (withPackageLoader.title === recipe.label) {
      return withPackageLoader;
    }
    return { ...withPackageLoader, title: recipe.label };
  });
}

function normalizeGitRoutePattern(value: string | undefined): string {
  return String(value ?? '').trim().replace(/^\/+/, '');
}

export function applyGitWorkspaceChromeToBindings<T extends {
  pageKey?: string;
  mountId?: string;
  routePattern?: string;
  nav?: {
    label?: string;
    icon?: string;
    group?: string;
    order?: number;
    description?: string;
    color?: string;
    separatorBefore?: boolean;
  } | null;
}>(rows: T[]): T[] {
  if (!isGitWorkspaceRuntimeEnabled()) {
    return rows;
  }

  const patch = buildGitNavigationPatch();
  const recipe = patch.items[0];
  const rewritten = rows.map((row) => {
    if (!row.pageKey || !isGitWorkspacePageKey(row.pageKey)) {
      return row;
    }
    const nextNav = {
      ...(row.nav ?? {}),
      label: recipe.label,
      icon: recipe.icon,
      group: patch.heading,
      order: recipe.order,
      description: recipe.description,
      color: recipe.iconColor,
      ...(recipe.separatorBefore ? { separatorBefore: true } : {}),
    };
    return {
      ...row,
      routePattern: recipe.routePattern,
      nav: nextNav,
    };
  });

  const seen = new Set<string>();
  const unique: T[] = [];
  for (const row of rewritten) {
    const key = `${row.mountId ?? ''}::${normalizeGitRoutePattern(row.routePattern)}::${row.pageKey ?? ''}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    unique.push(row);
  }
  return unique;
}

/** Re-apply the recipe when Studio navigation was reset while the package stays installed. */
export function ensureGitWorkspaceNavigationIfInstalled<T extends { id?: string; groups: GitNavGroup[] }>(
  manifest: T,
): T {
  if (!isGitWorkspaceRuntimeEnabled()) {
    return manifest;
  }

  const patch = buildGitNavigationPatch();
  if (String(manifest.id ?? '').trim() !== patch.navigationId) {
    return manifest;
  }

  const developmentGroup = manifest.groups.find((group) => (group.heading ?? null) === GIT_NAV_HEADING);
  const existingKeys = collectNavPageKeys(developmentGroup?.items ?? []);
  const recipe = patch.items[0];
  const missing = !existingKeys.has(recipe.pageKey);

  const relabeledItems = (developmentGroup?.items ?? []).map((item) => {
    if (!item.pageKey || !isGitWorkspacePageKey(item.pageKey)) {
      return item;
    }
    return {
      ...item,
      label: recipe.label,
      description: recipe.description,
      routePattern: recipe.routePattern,
      icon: recipe.icon,
      iconColor: recipe.iconColor,
      order: recipe.order,
      ...(recipe.separatorBefore ? { separatorBefore: true } : {}),
    };
  });

  const gitItems = missing
    ? [...relabeledItems, recipe].sort((left, right) => (left.order ?? 999) - (right.order ?? 999))
    : relabeledItems.sort((left, right) => (left.order ?? 999) - (right.order ?? 999));

  if (!developmentGroup) {
    return {
      ...manifest,
      groups: [
        ...manifest.groups,
        {
          heading: GIT_NAV_HEADING,
          order: patch.headingOrder,
          items: [recipe],
        },
      ].sort((left, right) => (left.order ?? 999) - (right.order ?? 999)),
    };
  }

  return {
    ...manifest,
    groups: manifest.groups.map((group) => (
      (group.heading ?? null) === GIT_NAV_HEADING
        ? { ...group, items: gitItems }
        : group
    )),
  };
}

export function filterGitWorkspaceNavigationUnlessInstalled<T extends { groups: Array<{ items: GitNavItem[] }> }>(
  manifest: T,
): T {
  if (isGitWorkspaceRuntimeEnabled()) {
    return manifest;
  }
  return {
    ...manifest,
    groups: manifest.groups
      .map((group) => ({ ...group, items: filterGitNavItems(group.items) }))
      .filter((group) => group.items.length > 0),
  };
}