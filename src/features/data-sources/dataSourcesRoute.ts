import { STUDIO_MOUNT_ID, toPortalRoutePattern } from '../../shared/api/contracts/platform/mountConstants';

const DATA_SOURCES_LIST_SEGMENT = 'data-sources';

function segmentsAfterList(rawSuffix: string | undefined): string[] {
  const segments = rawSuffix?.split('/').filter(Boolean) ?? [];
  if (segments.length === 0) {
    return [];
  }

  const listIndex = segments.lastIndexOf(DATA_SOURCES_LIST_SEGMENT);
  return listIndex >= 0 ? segments.slice(listIndex + 1) : segments;
}

/** Data Sources has no nested routes: any segment after the list is unknown. */
export function isUnknownDataSourcesNestedPath(rawSuffix: string | undefined): boolean {
  return segmentsAfterList(rawSuffix).length > 0;
}

export function buildDataSourcesListRelativePath(mountId: string = STUDIO_MOUNT_ID): string {
  if (mountId === STUDIO_MOUNT_ID) {
    return DATA_SOURCES_LIST_SEGMENT;
  }

  return toPortalRoutePattern(DATA_SOURCES_LIST_SEGMENT);
}
