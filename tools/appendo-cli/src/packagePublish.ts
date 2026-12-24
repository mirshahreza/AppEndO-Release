/** What `appendo publish-package` checks and builds before a package version enters the catalog (#290). */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { z } from 'zod';
import { satisfiesVersionRange } from '../../../src/core/packages/DependencyResolver';
import { packageArtifactSizeLimitError } from '../../../src/core/packages/packageArtifactLimits';
import { computePackageArtifactHashFromZip } from '../../../src/core/packages/packageArtifactHash';
import {
  isVerticalAppManifest,
  validateManifest,
  type PackageManifest,
} from '../../../src/core/packages/PackageManifestValidator';
import { checkRequiredAppVersion } from '../../../src/core/packages/requiredAppVersion';
import { compareSemver } from '../../../src/shared/lib/semver';
import {
  catalogListingFieldsSchema,
  formatCatalogIssues,
  isCatalogRelativePath,
  localizedTextSchema,
  type CatalogPackage,
  type CatalogPackageContents,
  type CatalogPackageVersion,
  type PackageCatalog,
} from '../../../src/shared/packages/packageCatalog';
import { forbiddenContentRegExp } from '../../../scripts/hygiene/verticalFootprintTokens.mjs';
import { SECRET_PATTERNS } from './secretScan';
import { fileSha256 } from './publishPlatform';
import { CliError, readJsonFile } from './util';

export const LISTING_FILE = 'market/listing.json';

const listingPath = z.string().refine(isCatalogRelativePath, 'Path must be relative to the market folder.');
const listingSchema = catalogListingFieldsSchema.extend({
  icon: listingPath,
  screenshots: z.array(z.strictObject({ file: listingPath, alt: localizedTextSchema })).min(2).max(5),
  /** What changed, per version. The version being published must be here. */
  changes: z.record(z.string(), z.strictObject({ notes: localizedTextSchema, security: z.boolean().optional() })),
});
export type PackageListing = z.infer<typeof listingSchema>;

export function readPackageListing(repoDir: string): PackageListing {
  const file = path.join(repoDir, LISTING_FILE);
  if (!fs.existsSync(file)) throw new CliError(`${LISTING_FILE} is missing: a public package needs a name, texts in en/fa/ar, an icon and screenshots.`);
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    throw new CliError(`${LISTING_FILE} is not valid JSON.`);
  }
  const parsed = listingSchema.safeParse(raw);
  if (!parsed.success) throw new CliError(`${LISTING_FILE} is not complete:\n- ${formatCatalogIssues(parsed.error).join('\n- ')}`);
  return parsed.data;
}

/** Only packages the owner named may be published, whatever their content looks like. */
export function assertPublicPackage(root: string, packageId: string): void {
  const { packages } = readJsonFile<{ packages?: Array<{ id?: string; public?: boolean }> }>(
    path.join(root, 'tools/appendo-cli/package-repos.json'), {},
  );
  if (!packages?.some((item) => item.id === packageId && item.public === true)) {
    throw new CliError(`"${packageId}" is not a public package. The owner sets "public": true on it in tools/appendo-cli/package-repos.json first.`);
  }
}

const TEXT_ENTRY = /\.(?:json|js|mjs|cjs|css|sql|md|txt|html|svg)$/i;

/** Private product names and secrets, by file; the matched text itself is never printed. */
export function findPackageContentProblems(files: ReadonlyArray<{ name: string; text: string }>): string[] {
  const privateNames = forbiddenContentRegExp() as RegExp;
  const hasPrivateName = (value: string): boolean => new RegExp(privateNames.source, privateNames.flags.replace('g', '')).test(value);
  return files.flatMap(({ name, text }) => {
    const problems: string[] = [];
    if (hasPrivateName(name) || hasPrivateName(text)) problems.push(`${name}: the name of a private product`);
    if (hasPrivateKey(text)) problems.push(`${name}: private key`);
    for (const pattern of TOKEN_PATTERNS) {
      if (pattern.re.test(text)) problems.push(`${name}: ${pattern.name}`);
    }
    return problems;
  });
}

/** Connection-string patterns match ordinary assignments in bundled code; tokens have a fixed shape. */
const TOKEN_PATTERNS = SECRET_PATTERNS.filter((item) => item.name !== 'private key' && !item.name.startsWith('password in'));

/** Keys printed in the source of a public library, by the sha256 of their body (ssh2 tests Ed25519 support with one). */
const LIBRARY_TEST_KEYS = new Set(['0739020d3a2d8f666ad29cc2a2255d10c719f498a888e09104f51c88fbb06156']);

/** A real key has a body after its header; SSH libraries also carry the bare header in their parser. */
function hasPrivateKey(text: string): boolean {
  return [...text.matchAll(/PRIVATE KEY-----(?:\\r|\\n|\s)*([A-Za-z0-9+/=]{40,})/g)]
    .some((match) => !LIBRARY_TEST_KEYS.has(crypto.createHash('sha256').update(match[1] ?? '').digest('hex')));
}

export type InspectedPackageZip = { manifest: PackageManifest; contents: CatalogPackageContents; sizeBytes: number; sha256: string };

const LANGUAGE_OF_BUNDLE: Record<string, string> = { us: 'en', ir: 'fa', iq: 'ar' };

function catalogOperations(zip: AdmZip, manifest: PackageManifest): string[] {
  return (manifest.capabilities.api_catalog ?? []).flatMap(({ entry }) => {
    const document = JSON.parse(zip.readAsText(entry)) as {
      operations?: Array<{ routes?: Array<{ method: string; path: string }> }>;
    };
    return (document.operations ?? []).flatMap((item) => (item.routes ?? []).map((route) => `${route.method} ${route.path}`));
  });
}

export function describePackageContents(zip: AdmZip, manifest: PackageManifest): CatalogPackageContents {
  const cap = manifest.capabilities;
  const unique = (values: readonly string[]): string[] => [...new Set(values)].sort();
  return {
    pages: unique([...(cap.ui_routes ?? []).map((item) => item.pageKey), ...(cap.designer_pages ?? []).map((item) => item.path)]),
    tables: unique(cap.db_objects.filter((item) => item.objectType === 'table').map((item) => item.objectName)),
    apis: unique([...cap.apis.map((item) => `${item.method} ${item.path}`), ...catalogOperations(zip, manifest)]),
    menus: unique([...(cap.navigations ?? []).map((item) => item.id), ...(cap.navigation_patches ?? []).map((item) => item.navigationId)]),
    workflows: unique((cap.workflows ?? []).map((item) => item.key)),
    serverModules: unique((cap.server_modules ?? []).map((item) => item.id)),
    languages: unique([
      ...(cap.culture_keys ?? []).map((item) => item.bundleId ?? 'us'),
      // `cultureDir` of the platform's packer: read from the ZIP, not named in the manifest.
      ...zip.getEntries().flatMap((entry) => /^culture\/([a-z]+)\.json$/.exec(entry.entryName)?.[1] ?? []),
    ].map((bundle) => LANGUAGE_OF_BUNDLE[bundle] ?? bundle)),
  };
}

export function inspectPackageZip(zipPath: string): InspectedPackageZip {
  const sizeBytes = fs.statSync(zipPath).size;
  const tooLarge = packageArtifactSizeLimitError(sizeBytes);
  if (tooLarge) throw new CliError(tooLarge);
  // GitHub refuses a file over 100 MB, after everything else has been done.
  if (sizeBytes > 95 * 1024 * 1024) throw new CliError('The ZIP is over 95 MB; the public repository cannot hold it.');
  const zip = new AdmZip(zipPath);
  const validation = validateManifest(JSON.parse(zip.readAsText('package.json')));
  if (!validation.valid || !validation.manifest) throw new CliError(`The ZIP manifest is invalid:\n- ${validation.errors.join('\n- ')}`);
  const manifest = validation.manifest;
  if (isVerticalAppManifest(manifest)) throw new CliError('A vertical product cannot be published as a public package.');
  if (computePackageArtifactHashFromZip(zip) !== manifest.integrity.artifactHash) throw new CliError('The ZIP content does not match its manifest.');
  const problems = findPackageContentProblems(zip.getEntries()
    .filter((entry) => !entry.isDirectory && TEXT_ENTRY.test(entry.entryName))
    .map((entry) => ({ name: entry.entryName, text: entry.getData().toString('utf8') })));
  if (problems.length > 0) throw new CliError(`The ZIP cannot be public:\n- ${problems.slice(0, 30).join('\n- ')}`);
  return { manifest, contents: describePackageContents(zip, manifest), sizeBytes, sha256: fileSha256(zipPath) };
}

/** Version order, platform and dependencies, all against what is already public. */
export function checkAgainstCatalog(catalog: PackageCatalog, manifest: PackageManifest): CatalogPackageVersion['dependencies'] {
  const published = catalog.packages.find((item) => item.id === manifest.id)?.versions ?? [];
  const latest = published[0]?.version;
  if (latest && compareSemver(manifest.version, latest) <= 0) {
    throw new CliError(`${manifest.id} ${latest} is already public; the next version must be higher than that, not ${manifest.version}.`);
  }
  if (!catalog.platform) throw new CliError('The catalog has no platform version yet. Run "appendo catalog platform <version>" first.');
  const platform = checkRequiredAppVersion(manifest.requiredAppVersion, catalog.platform.version);
  if (!platform.ok) {
    throw new CliError(`${manifest.id} needs platform ${manifest.requiredAppVersion}, but the latest public one is ${catalog.platform.version}. Nobody could install it.`);
  }
  return (manifest.dependencies ?? []).map((dependency) => {
    const versionRange = dependency.versionRange?.trim() || '*';
    const usable = catalog.packages.find((item) => item.id === dependency.packageId)?.versions
      .some((item) => !item.withdrawn && satisfiesVersionRange(item.version, versionRange));
    if (!usable) throw new CliError(`${manifest.id} depends on ${dependency.packageId} ${versionRange}, which is not public.`);
    return { packageId: dependency.packageId, versionRange };
  });
}

function pngSize(file: string): { width: number; height: number } | null {
  const head = fs.readFileSync(file).subarray(0, 24);
  if (head.length < 24 || head.toString('latin1', 1, 4) !== 'PNG' || head.toString('latin1', 12, 16) !== 'IHDR') return null;
  return { width: head.readUInt32BE(16), height: head.readUInt32BE(20) };
}

/** Copies the icon and screenshots under a name that holds their hash, so an old catalog keeps its images. */
export function copyListingImages(
  repoDir: string,
  dir: string,
  packageId: string,
  listing: PackageListing,
): Pick<CatalogPackage, 'icon' | 'screenshots'> {
  const copy = (relative: string): { path: string; sha256: string } => {
    const source = path.join(repoDir, 'market', relative);
    if (!fs.existsSync(source)) throw new CliError(`market/${relative} is missing.`);
    if (fs.statSync(source).size > 2 * 1024 * 1024) throw new CliError(`market/${relative} is over 2 MB.`);
    const sha256 = fileSha256(source);
    const target = `packages/${packageId}/images/${sha256.slice(0, 16)}${path.extname(relative).toLowerCase()}`;
    fs.mkdirSync(path.dirname(path.join(dir, target)), { recursive: true });
    fs.copyFileSync(source, path.join(dir, target));
    return { path: target, sha256 };
  };
  const iconFile = path.join(repoDir, 'market', listing.icon);
  if (/\.svg$/i.test(listing.icon)) {
    const svg = fs.existsSync(iconFile) ? fs.readFileSync(iconFile, 'utf8') : '';
    if (/<script|<foreignObject|\son[a-z]+\s*=|(?:href|src)\s*=\s*["'](?!#)|url\(\s*["']?(?!#)|<!ENTITY|@import/i.test(svg)) {
      throw new CliError('The icon must be a plain SVG: no scripts and no links to other files.');
    }
  } else if (!/\.png$/i.test(listing.icon)) throw new CliError('The icon must be an SVG or PNG file.');
  const sizes = listing.screenshots.map(({ file }) => {
    const source = path.join(repoDir, 'market', file);
    const size = fs.existsSync(source) ? pngSize(source) : null;
    if (!size) throw new CliError(`market/${file} is not a PNG image.`);
    return `${size.width}x${size.height}`;
  });
  if (new Set(sizes).size > 1) throw new CliError(`Screenshots must all have the same size, not ${[...new Set(sizes)].join(', ')}.`);
  return { icon: copy(listing.icon), screenshots: listing.screenshots.map(({ file, alt }) => ({ ...copy(file), alt })) };
}

/** Adds the version in front of the older ones; texts and images are always those of the newest listing. */
export function addPackageVersion(
  catalog: PackageCatalog,
  id: string,
  listing: PackageListing,
  images: Pick<CatalogPackage, 'icon' | 'screenshots'>,
  version: CatalogPackageVersion,
): PackageCatalog {
  const { changes: _changes, icon: _icon, screenshots: _screenshots, ...fields } = listing;
  const older = catalog.packages.find((item) => item.id === id)?.versions ?? [];
  const next: CatalogPackage = { ...fields, id, ...images, versions: [version, ...older] };
  return {
    ...catalog,
    packages: [...catalog.packages.filter((item) => item.id !== id), next].sort((a, b) => a.id.localeCompare(b.id)),
  };
}
