import { buildPackagePageLoaderRef } from '../../shared/api/contracts/package-manifest/verticalApp';

export type OwnedPageModuleRow = {
  pageKey: string;
  loaderKind?: string;
  loaderRef?: string;
  ownerPackageId?: string | null;
};

/** Map a registry page module to package runtime loader when it has an owner package id. */
export function coerceOwnedPackagePageModule<T extends OwnedPageModuleRow>(module: T): T {
  const owner = module.ownerPackageId?.trim();
  if (!owner) {
    return module;
  }
  return {
    ...module,
    loaderKind: 'package',
    loaderRef: buildPackagePageLoaderRef(owner, module.pageKey),
    ownerPackageId: owner,
  };
}