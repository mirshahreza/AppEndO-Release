import {
  resolveClosedBuilderPageKeys,
  type PlatformStudioToolsConfig,
} from '../../shared/api/contracts/studioTools/config';
import type { NavigationManifestItem } from '../../shared/api/contracts/platform/navigation';
import type { PlatformRuntimeConfig } from '../../shared/api/contracts/platform/types';

/**
 * Takes the pages of closed builder areas out of every menu and home widget. Their routes stay, so a
 * direct address shows why the page is closed instead of "not found". Open pages nested under a closed
 * one (API Talk under Server Functions) move up into its place.
 */
export function hideClosedBuilderPages(
  config: PlatformRuntimeConfig,
  studioTools: PlatformStudioToolsConfig,
): PlatformRuntimeConfig {
  const closed = resolveClosedBuilderPageKeys(studioTools);
  if (closed.size === 0) {
    return config;
  }
  const visibleItems = (items: NavigationManifestItem[]): NavigationManifestItem[] => items
    .flatMap((item) => {
      const children = item.children ? visibleItems(item.children) : undefined;
      if (item.pageKey && closed.has(item.pageKey)) {
        return (children ?? []).map((child, index) => ({
          ...child,
          order: item.order,
          separatorBefore: index === 0 ? item.separatorBefore : child.separatorBefore,
        }));
      }
      return [children ? { ...item, children } : item];
    })
    // No two separators in a row, and none first or last, where a closed page stood.
    .filter((item, index, list) => (
      item.type !== 'separator' || (index > 0 && index < list.length - 1 && list[index - 1].type !== 'separator')
    ));

  return {
    ...config,
    version: `${config.version}:closed-${[...closed].join(',')}`,
    navigations: config.navigations.map((navigation) => ({
      ...navigation,
      groups: navigation.groups.map((group) => ({ ...group, items: visibleItems(group.items) })),
    })),
    pageModules: config.pageModules.map((page) => (
      closed.has(page.pageKey) ? { ...page, homeWidgets: [] } : page
    )),
  };
}
