import { getEnabledInstalledVersionsMap } from '../../domain/package-domain/installStateRepository';
import { readInstalledPackageManifest } from '../../../core/packages/packagePublicUiAccess';
import {
  isPackagePersonalShortcutIcon,
  isPackageUiRouteSurface,
  type PackagePersonalShortcut,
  type PackagePublicPage,
} from '../../../shared/api/contracts/package-manifest/packageSurface';

const normalizeRoutePattern = (value: string): string => value.trim().replace(/^\/+/, '');

export function collectPackageSurfaceContributions(): {
  personalShortcuts: PackagePersonalShortcut[];
  publicPages: PackagePublicPage[];
} {
  const personalShortcuts: PackagePersonalShortcut[] = [];
  const publicPages: PackagePublicPage[] = [];

  for (const packageId of [...getEnabledInstalledVersionsMap().keys()].sort()) {
    const manifest = readInstalledPackageManifest(packageId);
    if (!manifest) {
      continue;
    }
    const routes = Array.isArray(manifest.capabilities.ui_routes) ? manifest.capabilities.ui_routes : [];
    const routeByPageKey = new Map(routes.map((route) => [route.pageKey, route]));

    for (const route of routes) {
      const surface = isPackageUiRouteSurface(route.surface) ? route.surface : 'studio';
      if (surface !== 'public') {
        continue;
      }
      const routePattern = normalizeRoutePattern(route.suggestedRoutePattern ?? '');
      if (!routePattern) {
        continue;
      }
      publicPages.push({
        packageId,
        pageKey: route.pageKey,
        routePattern,
      });
    }

    const shortcuts = Array.isArray(manifest.capabilities.personal_shortcuts)
      ? manifest.capabilities.personal_shortcuts
      : [];
    for (const shortcut of shortcuts) {
      if (!routeByPageKey.has(shortcut.pageKey)) {
        continue;
      }
      personalShortcuts.push({
        id: `${packageId}:${shortcut.id}`,
        packageId,
        pageKey: shortcut.pageKey,
        labelKey: shortcut.labelKey,
        descriptionKey: shortcut.descriptionKey,
        icon: isPackagePersonalShortcutIcon(shortcut.icon ?? '') ? shortcut.icon! : 'table-2',
        order: typeof shortcut.order === 'number' && Number.isFinite(shortcut.order) ? shortcut.order : 50,
      });
    }
  }

  personalShortcuts.sort((left, right) => left.order - right.order || left.id.localeCompare(right.id));
  return { personalShortcuts, publicPages };
}
