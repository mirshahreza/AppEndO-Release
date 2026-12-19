import { isPlatformBuiltinPageKey, IS_APPENDO_PLATFORM_REPO } from '../../../config/appEndoPlatformRepo';
import { coerceOwnedPackagePageModule } from '../../../core/packages/ownedPackagePageModule';
import { listDeploymentAppliedRecords } from '../../../core/packages/PackageFileStore';
import {
  isExtensionUiRoutesDeploymentApplied,
  isVerticalAppDeploymentApplied,
} from '../../../shared/api/contracts/package-manifest/deploymentApplied';
import { isPluginRuntimeEnabled } from '../../domain/package-domain/installStateRepository';

export type PackageHostRow = {
  ownerPackageId?: string | null;
  pageKey?: string | null;
  routePattern?: string | null;
  loaderRef?: string | null;
};

/** Loader ref namespaces that are platform builtins — not installable package ids. */
const BUILTIN_LOADER_REF_PACKAGE_IDS = new Set(['core', 'designer']);

function packageIdFromLoaderRef(loaderRef: string | null | undefined): string | null {
  const ref = loaderRef?.trim();
  if (!ref) return null;
  const colon = ref.indexOf(':');
  if (colon <= 0) return null;
  const packageId = ref.slice(0, colon).trim() || null;
  if (!packageId || BUILTIN_LOADER_REF_PACKAGE_IDS.has(packageId)) {
    return null;
  }
  return packageId;
}

/** Package id that currently deploys this pageKey (install manifest), if any. */
export function installedPackageIdForPageKey(pageKey: string): string | null {
  const key = pageKey.trim();
  if (!key) return null;
  for (const applied of listDeploymentAppliedRecords()) {
    if (isExtensionUiRoutesDeploymentApplied(applied)) {
      if (applied.routes.some((route) => route.pageKey?.trim() === key)) {
        return applied.packageId;
      }
      continue;
    }
    if (isVerticalAppDeploymentApplied(applied)) {
      const pages = applied.capabilities.pages ?? [];
      if (pages.some((page) => page.pageKey?.trim() === key)) {
        return applied.packageId;
      }
      const layouts = applied.capabilities.designer_layouts ?? [];
      if (layouts.some((layout) => layout.slug?.trim() === key)) {
        return applied.packageId;
      }
    }
  }
  return null;
}

export function isPackageRuntimeEnabled(packageId: string): boolean {
  return isPluginRuntimeEnabled(packageId);
}

export function includePackageHostRow(row: PackageHostRow): boolean {
  const owner = row.ownerPackageId?.trim();
  if (owner) {
    return isPluginRuntimeEnabled(owner);
  }
  if (!IS_APPENDO_PLATFORM_REPO) {
    return true;
  }
  const loaderPackageId = packageIdFromLoaderRef(row.loaderRef);
  if (loaderPackageId) {
    return isPluginRuntimeEnabled(loaderPackageId);
  }
  const pageKey = row.pageKey?.trim() ?? '';
  if (pageKey) {
    if (isPlatformBuiltinPageKey(pageKey)) {
      return true;
    }
    const deployedPackageId = installedPackageIdForPageKey(pageKey);
    if (deployedPackageId) {
      return isPluginRuntimeEnabled(deployedPackageId);
    }
  }
  if (!pageKey && !row.routePattern?.trim()) {
    return true;
  }
  return false;
}

type NavItemLike = {
  pageKey?: string | null;
  routePattern?: string | null;
  children?: NavItemLike[];
};

function filterNavItemsUnlessInstalled<T extends NavItemLike>(items: T[]): T[] {
  return items.flatMap((item) => {
    const pageKey = item.pageKey?.trim() ?? '';
    if (pageKey && !includePackageHostRow({ pageKey, routePattern: item.routePattern })) {
      return [];
    }
    if (!item.children?.length) {
      return [item];
    }
    const children = filterNavItemsUnlessInstalled(item.children);
    if (!children.length) {
      return [];
    }
    return [{ ...item, children }];
  });
}

export function filterPackageHostRowsUnlessInstalled<T extends PackageHostRow>(rows: T[]): T[] {
  return rows.filter(includePackageHostRow);
}

export function filterPackageNavigationsUnlessInstalled<
  T extends {
    id?: string | null;
    portalSegment?: string | null;
    groups?: Array<{ items?: NavItemLike[] }>;
  },
>(navigations: T[]): T[] {
  return navigations.flatMap((nav) => {
    const navId = (nav.id ?? nav.portalSegment ?? '').trim();
    if (navId) {
      for (const applied of listDeploymentAppliedRecords()) {
        if (applied.kind !== 'vertical-app') {
          continue;
        }
        const shellKey = applied.capabilities.shell.key?.trim();
        if (shellKey && shellKey === navId) {
          if (!isPluginRuntimeEnabled(applied.packageId)) {
            return [];
          }
          break;
        }
      }
    }
    if (!nav.groups?.length) {
      return [nav];
    }
    const groups = nav.groups.flatMap((group) => {
      const items = filterNavItemsUnlessInstalled(group.items ?? []);
      if (!items.length) {
        return [];
      }
      return [{ ...group, items }];
    });
    if (!groups.length) {
      return [];
    }
    return [{ ...nav, groups }];
  });
}

export function installedPackageRuntimeFingerprints(): string[] {
  return listDeploymentAppliedRecords().map(
    (record) => `${record.packageId}:${isPluginRuntimeEnabled(record.packageId) ? 'on' : 'off'}`,
  );
}

export function mapPackagePageModuleWhenInstalled<
  T extends {
    pageKey: string;
    loaderKind?: string;
    loaderRef?: string;
    ownerPackageId?: string | null;
  },
>(module: T): T {
  const owner = module.ownerPackageId?.trim();
  if (!owner || !isPluginRuntimeEnabled(owner)) {
    return module;
  }
  return coerceOwnedPackagePageModule(module);
}