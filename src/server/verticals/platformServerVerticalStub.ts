/** Platform repo: private vertical server bridge symbols (inert stubs). */

export const VERTICAL_PRODUCT_PACKAGE_ID = 'private-vertical';
export const VERTICAL_PRODUCT_PACKAGE_VERSION = '0.0.0';
export const VERTICAL_PRODUCT_PORTAL_SEGMENT = 'private-vertical';
export const OPTIONAL_PRODUCT_PACKAGE_ID = 'optional-product';

export const SQL_INSTALL_ORDER: readonly string[] = [];
export const VERTICAL_MEMBER_DIRECTORY_LIST_BUILTIN_CACHE_GENERATION = 0;
export const VERTICAL_MEMBER_HISTORY_COLUMN_MARKS: readonly string[] = [];
/** No private-vertical DB install gate in the platform repo — core treats null as “not blocking”. */
export function verticalDbInstallBlockPromise(): Promise<void> | null {
  return null;
}

export function isVerticalProductHostPageKey(_pageKey: string): boolean { return false; }
export function isVerticalProductRoutePattern(_route: string): boolean { return false; }
export function coerceVerticalProductPackagePageModule<T>(module: T): T { return module; }
export function coerceOptionalProductPackagePageModule<T>(module: T): T { return module; }
export function verticalGeoResponsibilityCanAccessSection(..._args: unknown[]): boolean { return false; }
export function bootStampMatchesCurrentFingerprint(..._args: unknown[]): boolean { return true; }
export function resolveVerticalPhase1DbInstallDir(): string { return ''; }
export function verticalProductContentPackageVersion(version: string): string { return version; }
export function computeVerticalProductUiArtifactDigest(): string { return ''; }

export async function installVerticalSchemaSqlServer(): Promise<void> {}
export async function ensureVerticalCoursesActivitiesSchema(): Promise<void> {}
export async function ensureVerticalDbObjects(): Promise<void> {}
export function resetVerticalDbObjectsInstallState(): void {}
export async function ensureVerticalGeoResponsibilitySchema(): Promise<void> {}
export async function ensureVerticalMemberDossierSatellitesSchema(): Promise<void> {}
export async function ensureVerticalMemberImageFixEditorSchema(): Promise<void> {}
export async function ensureVerticalMemberPhoneRequestsSchema(): Promise<void> {}
export async function ensureVerticalMembersSelfRegistrationSchema(): Promise<void> {}
export async function ensureVerticalNakhebinPhoneSchema(): Promise<void> {}
export async function ensureVerticalBusinessRuleDocTable(): Promise<void> {}

export function startVerticalGeoAncestorChecksumRefresh(): void {}
export function stopVerticalGeoAncestorChecksumRefresh(): void {}
export async function refreshVerticalGeoLegacyAncestorsAfterBaseInfoWrite(): Promise<void> {}
export async function canLinkedVerticalMemberAccessFaceAsset(): Promise<boolean> { return false; }
export function resolveVerticalMemberShellIdentityOverlay(): null { return null; }
export function buildVerticalSessionContextPackageEntries(): readonly never[] { return []; }
export async function resolveAvatarUsernamesForUserIds(): Promise<Map<number, string>> { return new Map(); }
export function resolveVerticalCoursesActivitiesApiAllowRoles(): string[] { return []; }
export async function publishVerticalProductPlatformRegistryFromSnapshot(): Promise<void> {}
export async function unpublishVerticalProductPlatformRegistry(): Promise<void> {}
export function isVerticalProductRuntimeEnabled(): boolean { return false; }
export function filterVerticalProductHostRowsUnlessInstalled<T>(rows: T[]): T[] { return rows; }
export function filterVerticalProductNavigationsUnlessInstalled<T>(rows: T[]): T[] { return rows; }
export function isOptionalProductRuntimeEnabled(): boolean { return false; }
export function filterOptionalProductHostRowsUnlessInstalled<T>(rows: T[]): T[] { return rows; }

export async function loginVerticalStaffMemberPortalLoginAs(): Promise<never> {
  throw new Error('Staff portal login is not available on platform.');
}
export function resolveVerticalStaffMemberPortalCultureId(): null { return null; }
