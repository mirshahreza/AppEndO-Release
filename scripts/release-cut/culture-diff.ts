/**
 * Read-only. Prints repo-vs-settings drift for private-vertical culture keys and a few settings flags.
 * Does not write settings, does not open a database, and does not print secret values.
 *
 *   npm run culture:diff
 */
import { DEFAULT_PLATFORM_FEEDBACK_POLICY } from '../../src/shared/api/contracts/feedback/constants';
import { DEFAULT_PLATFORM_ROUTE_LOADING_CONFIG } from '../../src/shared/api/contracts/routeLoading/constants';
import { readPlatformBlobSeedsFromExample } from '../../src/server/services/settings/platformSettingsSeed';
import { loadVerticalCultureKeyBundles } from '../vertical-phase3/verticalCultureKeysInstall';
import { diffCultureBundles, diffSettingsFlags, listKeptOverrides } from './cultureSettingsDiff';
import { readSettingsForCultureReport, readStoredCulture, resolveSettingsPath } from './readSettingsForCultureReport';

const settingsPath = resolveSettingsPath();
const settings = readSettingsForCultureReport(settingsPath);
const { en, ir, iq } = loadVerticalCultureKeyBundles();
const stored = readStoredCulture(settings);
const drift = diffCultureBundles({ us: en, ir, iq }, stored.bundles);
const kept = listKeptOverrides(stored.cultureOverrides);
const seeds = readPlatformBlobSeedsFromExample();
const defaults: Record<string, unknown> = {
  ...seeds,
  platformFeedback: {
    policy: DEFAULT_PLATFORM_FEEDBACK_POLICY,
    routingRules: [],
  },
  platformRouteLoading: DEFAULT_PLATFORM_ROUTE_LOADING_CONFIG,
};
const flagDrift = diffSettingsFlags(defaults, settings ?? {});

console.log(settings
  ? `Culture diff against ${settingsPath} (read-only).`
  : 'No settings file. Stored bundles are treated as empty. Nothing was written.');
console.log(`Repo keys missing or different: ${drift.length}. Admin overrides kept: ${kept.length}.`);
for (const row of drift.slice(0, 30)) {
  console.log(`- ${row.bundleId} ${row.key} (${row.kind})`);
}
if (drift.length > 30) console.log(`- … ${drift.length - 30} more`);
if (kept.length > 0) {
  console.log('Admin overrides stay in settings and are not part of the repo drift:');
  for (const row of kept.slice(0, 30)) console.log(`- ${row.cultureId} ${row.key}`);
  if (kept.length > 30) console.log(`- … ${kept.length - 30} more`);
}
console.log(`Settings flags different from repo defaults: ${flagDrift.length}.`);
for (const path of flagDrift.slice(0, 30)) console.log(`- ${path}`);
if (flagDrift.length > 30) console.log(`- … ${flagDrift.length - 30} more`);
