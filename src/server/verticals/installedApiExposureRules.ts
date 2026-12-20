import {
  CORE_PUBLIC_API_RULES,
  CORE_RATE_LIMITED_INTERNAL_API_RULES,
  type PublicApiRule,
  type RateLimitedInternalApiRule,
} from '../config/apiExposure';
import {
  packageServerModulePublicApiRules,
  packageServerModuleRateLimitedInternalApiRules,
} from '../services/package-runtime/packageServerModuleRuntime.service';
import { installedServerVerticals } from './installedServerVerticals';

export type InstalledApiExposureRules = {
  readonly publicRules: readonly PublicApiRule[];
  readonly rateLimitedInternalRules: readonly RateLimitedInternalApiRule[];
};

/**
 * Core rules first, then each installed vertical's (issue #290), then the enabled packages' server
 * modules' (#111). The package part is read on every access, so enabling or disabling a package
 * changes what is public without a restart.
 */
export const installedApiExposureRules = (): InstalledApiExposureRules => {
  const publicRules = [
    ...CORE_PUBLIC_API_RULES,
    ...installedServerVerticals.flatMap((vertical) => vertical.publicApiRules ?? []),
  ];
  const rateLimitedInternalRules = [
    ...CORE_RATE_LIMITED_INTERNAL_API_RULES,
    ...installedServerVerticals.flatMap((vertical) => vertical.rateLimitedInternalApiRules ?? []),
  ];
  return {
    get publicRules() {
      const fromPackages = packageServerModulePublicApiRules();
      return fromPackages.length ? [...publicRules, ...fromPackages] : publicRules;
    },
    get rateLimitedInternalRules() {
      const fromPackages = packageServerModuleRateLimitedInternalApiRules();
      return fromPackages.length ? [...rateLimitedInternalRules, ...fromPackages] : rateLimitedInternalRules;
    },
  };
};
