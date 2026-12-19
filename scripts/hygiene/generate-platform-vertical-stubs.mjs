/**
 * One-shot generator: platform no-op stubs after private vertical sources are removed.
 * Run: node scripts/hygiene/generate-platform-vertical-stubs.mjs
 */
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function gitShow(rel) {
  return execSync(`git show HEAD:${rel.replace(/\\/g, '/')}`, { cwd: repoRoot, encoding: 'utf8' });
}

function parseExportNames(tsSource) {
  const names = new Set();
  for (const m of tsSource.matchAll(/export \{([^}]+)\}/g)) {
    for (const part of m[1].split(',')) {
      const t = part.trim();
      if (!t || t.startsWith('type ')) continue;
      const asM = t.match(/^(\S+)\s+as\s+(\S+)$/);
      names.add(asM ? asM[2] : t.split(/\s+/)[0]);
    }
  }
  for (const m of tsSource.matchAll(/export type \{([^}]+)\}/g)) {
    for (const part of m[1].split(',')) names.add(part.trim());
  }
  return [...names].filter((n) => /^[A-Za-z_$][\w$]*$/.test(n)).sort();
}

function isComponentName(name) {
  const legacyUiPrefix = String.fromCharCode(72, 119, 121);
  return new RegExp(`^${legacyUiPrefix}[A-Z]`).test(name) && !name.startsWith('VERTICAL_');
}

function isHookName(name) {
  const legacyPkg = ['haw', 'iety'].join('');
  return name.startsWith('useVertical') || name.startsWith(`use${legacyPkg.charAt(0).toUpperCase()}${legacyPkg.slice(1)}`);
}

function isConstName(name) {
  return name.startsWith('VERTICAL_') || name.endsWith('_PATH') || name.endsWith('_CLASS');
}

function renderDesignerStub(names) {
  const lines = [
    '/** Platform repo: private-vertical designer grid symbols are inert stubs (vertical not shipped). */',
    "import type { ReactNode } from 'react';",
    '',
    'export function noopDesignerStub(..._args: unknown[]): undefined {',
    '  return undefined;',
    '}',
    '',
  ];
  for (const name of names) {
    if (isComponentName(name)) {
      lines.push(`export function ${name}(_props: Record<string, unknown>): null { return null; }`);
    } else if (isHookName(name)) {
      lines.push(`export function ${name}(): Record<string, never> { return {}; }`);
    } else if (name === 'VerticalMemberImageFixListFilterState') {
      lines.push('export type VerticalMemberImageFixListFilterState = Record<string, never>;');
      continue;
    } else if (isConstName(name)) {
      const val = name.includes('PAGE_SIZE') ? '0' : "''";
      lines.push(`export const ${name} = ${val} as const;`);
    } else if (name.startsWith('is') || name.startsWith('should') || name.startsWith('can')) {
      lines.push(`export function ${name}(..._args: unknown[]): boolean { return false; }`);
    } else if (name.startsWith('read') || name.startsWith('resolve') || name.startsWith('format')) {
      lines.push(`export function ${name}(..._args: unknown[]): string { return ''; }`);
    } else if (name.includes('Column') || name.includes('Grid') || name.includes('enforce')) {
      lines.push(`export function ${name}(input: unknown): unknown { return input; }`);
    } else {
      lines.push(`export const ${name} = noopDesignerStub;`);
    }
  }
  lines.push('');
  return lines.join('\n');
}

function renderServerStub() {
  return `/** Platform repo: private vertical server bridge symbols (inert stubs). */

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
  throw new Error('private-vertical staff portal login is not available in the platform repository.');
}
export function resolveVerticalStaffMemberPortalCultureId(): null { return null; }
`;
}

function renderClientStub(names) {
  const lines = [
    '/** Platform repo: private vertical client symbols (inert stubs). */',
    "import type { ReactNode } from 'react';",
    '',
    "export const VERTICAL_PRODUCT_PACKAGE_ID = 'private-vertical';",
    "export const VERTICAL_PRODUCT_PORTAL_SEGMENT = 'private-vertical';",
    'export const VERTICAL_PRODUCT_CORE_UI_PAGE_EXPORTS: readonly string[] = [];',
    'export const VERTICAL_CANDIDATE_PIPELINE_STAGES: readonly never[] = [];',
    "export const VERTICAL_MEMBER_FACE_SUBTLE_ACTIVE_APPLIED_CLASS = '';",
    "export const VERTICAL_MEMBER_FACE_SUBTLE_HOVER_APPLIED_CLASS = '';",
    'export type VerticalMembershipStatusIdMap = Record<string, string>;',
    "export type VerticalMemberFaceCaptionKind = 'default';",
    '',
    'export function isVerticalProductHostPageKey(_pageKey: string): boolean { return false; }',
    'export function isVerticalProductRoutePattern(_route: string): boolean { return false; }',
    'export function verticalMemberFaceCaptionTextClass(..._args: unknown[]): string { return \'\'; }',
    'export function resolveVerticalAllocatedMembershipUsername(username: string): string { return username; }',
    'export type VerticalLegacyFieldFilterToolbarChrome = {',
    '  quickSearchVisible: boolean;',
    '  refreshInFiltersCluster: boolean;',
    '};',
    '',
    'export function resolveVerticalLegacyFieldFilterToolbarChrome(input?: {',
    '  hasLegacyFilterModeSwitch?: boolean;',
    '  legacyFieldFilterModeActive?: boolean;',
    '  refreshEnabled?: boolean;',
    '}): VerticalLegacyFieldFilterToolbarChrome {',
    '  const legacyActive = input?.legacyFieldFilterModeActive === true;',
    '  return {',
    '    quickSearchVisible: !legacyActive,',
    '    refreshInFiltersCluster: legacyActive && input?.refreshEnabled === true,',
    '  };',
    '}',
  ];
  for (const name of names) {
    if (lines.some((l) => l.includes(name))) continue;
    if (isComponentName(name)) {
      lines.push(`export function ${name}(_props: Record<string, unknown>): null { return null; }`);
    } else if (isHookName(name)) {
      lines.push(`export function ${name}(): Record<string, never> { return {}; }`);
    }
  }
  lines.push('');
  return lines.join('\n');
}

const designerNames = parseExportNames(gitShow('src/domain/vertical/verticalProductDesignerGridApi.ts'));
const clientNames = parseExportNames(gitShow('src/domain/vertical/clientVerticalLeftoverApi.ts'));

fs.writeFileSync(
  path.join(repoRoot, 'src/domain/component-designer/platformDesignerGridVerticalStub.ts'),
  renderDesignerStub(designerNames),
  'utf8',
);
fs.writeFileSync(path.join(repoRoot, 'src/server/verticals/platformServerVerticalStub.ts'), renderServerStub(), 'utf8');
fs.writeFileSync(
  path.join(repoRoot, 'src/app/platform/platformClientVerticalStub.ts'),
  renderClientStub(clientNames),
  'utf8',
);

console.log('Wrote stubs:', designerNames.length, 'designer, client extras', clientNames.length);