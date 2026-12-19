import { satisfiesVersionRange } from './DependencyResolver';

/**
 * Studio-era manifests default to >=1.0.0 while the platform ship line remains 0.0.x.
 * Remap only that legacy floor bound to the current semver line for install gates.
 */
export function normalizeRequiredAppPlatformRange(range: string): string {
  const tokens = String(range || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) {
    return range;
  }
  const normalized = tokens.map((token) => {
    const match = token.match(/^(<=|>=|<|>|=)?(\d+\.\d+\.\d+)$/);
    if (!match) {
      return token;
    }
    const op = match[1] || '=';
    const bound = match[2];
    if (bound === '1.0.0' && (op === '>=' || op === '>')) {
      return `${op}0.0.1`;
    }
    return token;
  });
  return normalized.join(' ');
}

export type RequiredAppVersionCheckResult =
  | { ok: true }
  | { ok: false; platformVersion: string; requiredAppVersion: string };

export const checkRequiredAppVersion = (
  requiredAppVersion: string | undefined,
  platformVersion: string,
): RequiredAppVersionCheckResult => {
  const range = String(requiredAppVersion ?? '').trim();
  const platform = String(platformVersion ?? '').trim() || '0.0.0';
  if (!range) {
    return { ok: true };
  }
  const effectiveRange = normalizeRequiredAppPlatformRange(range);
  if (!satisfiesVersionRange(platform, effectiveRange)) {
    return { ok: false, platformVersion: platform, requiredAppVersion: range };
  }
  return { ok: true };
};