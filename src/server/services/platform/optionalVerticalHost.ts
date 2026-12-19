import type { PlatformPageModule } from '../../../shared/api/contracts/platform/types';
import {
  filterPackageHostRowsUnlessInstalled,
  includePackageHostRow,
  mapPackagePageModuleWhenInstalled,
} from './installedPackageRuntime';

type HostRow = {
  ownerPackageId?: string | null;
  pageKey?: string | null;
  routePattern?: string | null;
  id?: string | number | null;
  mountId?: string | null;
  pathPrefix?: string | null;
  navigationRef?: string | null;
  shellKey?: string | null;
};

/** @deprecated Use `includePackageHostRow` — kept for import stability. */
export function includeOptionalVerticalCoreRow(ownerPackageId: string | null | undefined): boolean {
  return includePackageHostRow({ ownerPackageId });
}

export function mapOptionalVerticalPageModule(module: PlatformPageModule): PlatformPageModule {
  return mapPackagePageModuleWhenInstalled(module);
}

export function filterOptionalVerticalHostRows<T extends HostRow>(rows: T[]): T[] {
  return filterPackageHostRowsUnlessInstalled(rows);
}

export function optionalVerticalRuntimeStamp(): string {
  return 'registry';
}