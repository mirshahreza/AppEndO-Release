import { userCultureContext } from '../culture/userCulture.service';
import { serverText } from '../../../core/culture/serverText';
import { logger } from '../../../core/logging/Logger';
import { readInstallState, readPackageIndex } from '../../../core/packages/PackageFileStore';
import { openSignedCatalog, type CatalogPublicKey } from '../../../core/packages/packageCatalogSignature';
import { TRUSTED_CATALOG_KEYS } from '../../../core/packages/packageCatalogTrustedKeys';
import { PACKAGE_CATALOG_FILE, PACKAGE_CATALOG_SIGNATURE_FILE } from '../../../shared/packages/packageCatalog';
import {
  packageCatalogSettingsSchema,
  parsePackageCatalogSettings,
  type PackageCatalogSettings,
  type PackageUpdatesReport,
} from '../../../shared/api/contracts/package-updates/types';
import { readInstalledPlatformPackageVersion, resolvePlatformVersion } from '../../../shared/lib/releaseInfo/readReleaseVersions';
import { HttpError } from '../../errors/HttpError';
import { getCachedFlatSettings, mergeCachedFlatSettings } from '../settings/appSettingsCache';
import { dispatchNotificationForRole } from '../notifications/notificationDispatch';
import { fetchCatalogBytes } from './catalogFetch';
import { describeCatalogStatus, readCachedCatalog, readCatalogState, writeCachedCatalog, writeCatalogState } from './catalogStore';
import { computePackageUpdates, computePlatformUpdate, type InstalledPackageVersion } from './computeUpdates';

const FETCH_TIMEOUT_MS = 10_000;
const MAX_CATALOG_BYTES = 5 * 1024 * 1024;
const PACKAGE_UPDATES_EVENT_TYPE = 'platform.updates';
const PACKAGE_UPDATES_HREF = '/studio/package-manager?overlay=dialog/updates';

export type PackageUpdatesDeps = {
  fetchImpl: typeof fetch;
  trustedKeys: readonly CatalogPublicKey[];
  settings: () => PackageCatalogSettings;
  platformVersion: () => string;
  runsFromPackage: () => boolean;
  installed: () => InstalledPackageVersion[];
  notifyAdmins: (input: { textFor: (userId: number) => Promise<{ title: string; body: string }>; severity: string }) => Promise<void>;
};

export const defaultPackageUpdatesDeps: PackageUpdatesDeps = {
  fetchImpl: (...args) => fetch(...args),
  trustedKeys: TRUSTED_CATALOG_KEYS,
  settings: () => parsePackageCatalogSettings(getCachedFlatSettings().packageCatalog),
  platformVersion: resolvePlatformVersion,
  runsFromPackage: () => readInstalledPlatformPackageVersion() !== null,
  installed: () => readPackageIndex().packages.flatMap(({ packageId }) => {
    const version = readInstallState(packageId)?.activeVersion;
    return version ? [{ packageId, version }] : [];
  }),
  notifyAdmins: async (input) => {
    await dispatchNotificationForRole({
      ...input, roleId: 'ADMIN', href: PACKAGE_UPDATES_HREF, eventType: PACKAGE_UPDATES_EVENT_TYPE,
    });
  },
};

const fetchCatalogFile = async (fetchImpl: typeof fetch, url: string): Promise<string> => (
  (await fetchCatalogBytes(fetchImpl, url, { maxBytes: MAX_CATALOG_BYTES, timeoutMs: FETCH_TIMEOUT_MS })).toString('utf8')
);

/** The report comes from the saved catalog only, so opening the page never waits for the internet. */
export function readPackageUpdates(deps: PackageUpdatesDeps = defaultPackageUpdatesDeps): PackageUpdatesReport {
  const settings = deps.settings();
  const platformVersion = deps.platformVersion();
  const base = { platformVersion, settings, platform: null, packages: [], catalogPublishedAt: null };
  if (deps.trustedKeys.length === 0) return { ...base, status: 'unsupported', checkedAt: null };
  const state = readCatalogState();
  const { checkedAt } = state;
  const catalog = readCachedCatalog(deps.trustedKeys);
  const status = describeCatalogStatus(state, catalog);
  if (!catalog) return { ...base, status, checkedAt };
  return {
    ...base,
    status,
    checkedAt,
    catalogPublishedAt: catalog.publishedAt,
    platform: computePlatformUpdate(catalog, platformVersion, deps.runsFromPackage()),
    packages: computePackageUpdates(catalog, deps.installed(), platformVersion, settings.url),
  };
}

let running: Promise<PackageUpdatesReport> | null = null;

/** Downloads the catalog. A failure keeps the last good one and only changes the status. */
export function checkPackageUpdates(deps: PackageUpdatesDeps = defaultPackageUpdatesDeps): Promise<PackageUpdatesReport> {
  running ??= runCheck(deps).finally(() => { running = null; });
  return running;
}

async function runCheck(deps: PackageUpdatesDeps): Promise<PackageUpdatesReport> {
  if (deps.trustedKeys.length === 0) return readPackageUpdates(deps);
  const checkedAt = new Date().toISOString();
  const { url } = deps.settings();
  let files: [string, string];
  try {
    files = await Promise.all([
      fetchCatalogFile(deps.fetchImpl, new URL(PACKAGE_CATALOG_FILE, url).toString()),
      fetchCatalogFile(deps.fetchImpl, new URL(PACKAGE_CATALOG_SIGNATURE_FILE, url).toString()),
    ]);
  } catch (error) {
    logger.info('PackageUpdates', 'The package catalog could not be read', { reason: error instanceof Error ? error.message : String(error) });
    writeCatalogState({ status: 'unreachable', checkedAt });
    return readPackageUpdates(deps);
  }
  const opened = openSignedCatalog(Buffer.from(files[0], 'utf8'), files[1], deps.trustedKeys);
  const known = readCachedCatalog(deps.trustedKeys);
  // An older catalog is refused too: replaying one could hide a security update.
  const problem = !opened.ok ? opened.errors.join(' ')
    : known && opened.catalog.sequence < known.sequence ? `Catalog ${opened.catalog.sequence} is older than ${known.sequence}.` : null;
  if (problem) {
    logger.warn('PackageUpdates', 'The package catalog was refused', { reason: problem });
    writeCatalogState({ status: 'refused', checkedAt });
    return readPackageUpdates(deps);
  }
  writeCachedCatalog(files[0], files[1]);
  writeCatalogState({ status: 'ok', checkedAt });
  return readPackageUpdates(deps);
}

/** One notification per version for every admin, however often the check runs. */
export async function announcePackageUpdates(report: PackageUpdatesReport, deps: PackageUpdatesDeps = defaultPackageUpdatesDeps): Promise<number> {
  const notices = [
    ...(report.platform ? [{
      key: `platform@${report.platform.version}`,
      label: `AppEndO ${report.platform.version}`,
      security: report.platform.security,
    }] : []),
    ...report.packages.flatMap((item) => (item.version ? [{
      key: `${item.packageId}@${item.version}`,
      label: `${item.name.en} ${item.version}`,
      security: item.security,
    }] : [])),
  ];
  let sent = 0;
  for (const notice of notices) {
    if (readCatalogState().announced.includes(notice.key)) continue;
    await deps.notifyAdmins({
      textFor: async (userId) => {
        const { language } = await userCultureContext(userId);
        return {
          title: await serverText(notice.security ? 'packages.updates.noticeSecurity' : 'packages.updates.notice', language, { name: notice.label }),
          body: await serverText('packages.updates.noticeBody', language),
        };
      },
      severity: notice.security ? 'warning' : 'info',
    });
    writeCatalogState({ announced: [...readCatalogState().announced, notice.key].slice(-500) });
    sent += 1;
  }
  return sent;
}

/** The daily job of the worker leader. */
export async function runDailyPackageUpdateCheck(deps: PackageUpdatesDeps = defaultPackageUpdatesDeps): Promise<void> {
  if (deps.trustedKeys.length === 0 || !deps.settings().checkDaily) return;
  await announcePackageUpdates(await checkPackageUpdates(deps), deps);
}

export async function savePackageCatalogSettings(raw: unknown, actorId: number | null): Promise<PackageUpdatesReport> {
  const parsed = packageCatalogSettingsSchema.safeParse(raw);
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0]?.message ?? 'The catalog settings are not valid.');
  await mergeCachedFlatSettings({ packageCatalog: parsed.data }, actorId);
  return readPackageUpdates();
}
