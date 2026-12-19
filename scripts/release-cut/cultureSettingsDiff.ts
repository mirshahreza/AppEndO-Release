/** Read-only comparison of repo culture packs and settings defaults against a settings file. */

export type BundleMap = Record<string, Record<string, string>>;

export type CultureDrift = {
  bundleId: string;
  key: string;
  kind: 'missing' | 'different';
};

export type KeptOverride = {
  cultureId: string;
  key: string;
};

const SECRET_KEY = /secret|password|token|connection|credential/i;

export function assertSettingsTextIsNotLegacy(text: string): void {
  const normalized = text.toLowerCase();
  if (normalized.includes('185.4.115.227') || normalized.includes('membersv2')) {
    throw new Error('Refusing settings that point at the legacy MembersV2 database.');
  }
}

export function diffCultureBundles(repo: BundleMap, stored: BundleMap): CultureDrift[] {
  const rows: CultureDrift[] = [];
  for (const [bundleId, keys] of Object.entries(repo)) {
    const current = stored[bundleId] ?? {};
    for (const [key, value] of Object.entries(keys)) {
      if (!(key in current)) {
        rows.push({ bundleId, key, kind: 'missing' });
        continue;
      }
      if (current[key] !== value) {
        rows.push({ bundleId, key, kind: 'different' });
      }
    }
  }
  rows.sort((left, right) =>
    left.bundleId.localeCompare(right.bundleId) || left.key.localeCompare(right.key));
  return rows;
}

/** Merge admin overrides into a culture pack. The result is what a pull request should commit. */
export function applyOverridesToPack(
  pack: Record<string, string>,
  overrides: Record<string, string> | undefined,
): Record<string, string> {
  return { ...pack, ...(overrides ?? {}) };
}

export function listKeptOverrides(
  overrides: Record<string, Record<string, string>> | undefined,
): KeptOverride[] {
  const rows: KeptOverride[] = [];
  for (const [cultureId, entries] of Object.entries(overrides ?? {})) {
    for (const key of Object.keys(entries ?? {})) {
      rows.push({ cultureId, key });
    }
  }
  rows.sort((left, right) =>
    left.cultureId.localeCompare(right.cultureId) || left.key.localeCompare(right.key));
  return rows;
}

/** Paths whose JSON value differs. Secret-like keys are skipped and never printed. */
export function diffSettingsFlags(
  defaults: Record<string, unknown>,
  stored: Record<string, unknown> | undefined,
  prefix = '',
): string[] {
  const lines: string[] = [];
  for (const [key, value] of Object.entries(defaults)) {
    if (SECRET_KEY.test(key)) continue;
    const path = prefix ? `${prefix}.${key}` : key;
    const actual = stored?.[key];
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const child = actual && typeof actual === 'object' && !Array.isArray(actual)
        ? actual as Record<string, unknown>
        : {};
      lines.push(...diffSettingsFlags(value as Record<string, unknown>, child, path));
      continue;
    }
    if (JSON.stringify(value) !== JSON.stringify(actual)) {
      lines.push(path);
    }
  }
  return lines;
}

export function redactSecrets(text: string): string {
  return text.replace(/password=[^;\s]*/gi, 'password=***');
}
