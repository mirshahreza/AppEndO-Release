import { isGeoPlaceholderCanonicalTitle } from './baseInfoGeoPlaceholderTitle';

/** Short names the package geo ETL gives the nodes it creates from the legacy member database. */
const LEGACY_GEO_SHORT_NAME_RE = /^vertical-(iraq|province|region|maktab|ghavateh|circle|eghtera|tamvin)(-|$)/i;

/**
 * True for a Base Info node that the geo ETL created from the legacy member database (Iraq geo tree).
 * Publish 8 never writes titles on these: the ETL owns legacy geo titles.
 */
export function isLegacyOriginGeoBaseInfo(row: {
  title?: string | null;
  shortName?: string | null;
  metadata?: string | null;
}): boolean {
  if (/"verticalGeoKind"\s*:/.test(String(row.metadata ?? ''))) return true;
  if (LEGACY_GEO_SHORT_NAME_RE.test(String(row.shortName ?? '').trim())) return true;
  return isGeoPlaceholderCanonicalTitle(row.title);
}
