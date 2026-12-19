import {
  CORE_PUBLIC_API_RULES,
  CORE_RATE_LIMITED_INTERNAL_API_RULES,
  type PublicApiRule,
  type RateLimitedInternalApiRule,
} from '../config/apiExposure';
import { installedServerVerticals } from './installedServerVerticals';

export type InstalledApiExposureRules = {
  publicRules: readonly PublicApiRule[];
  rateLimitedInternalRules: readonly RateLimitedInternalApiRule[];
};

/** Core rules first, then each installed vertical's (issue #290). */
export const installedApiExposureRules = (): InstalledApiExposureRules => ({
  publicRules: [
    ...CORE_PUBLIC_API_RULES,
    ...installedServerVerticals.flatMap((vertical) => vertical.publicApiRules ?? []),
  ],
  rateLimitedInternalRules: [
    ...CORE_RATE_LIMITED_INTERNAL_API_RULES,
    ...installedServerVerticals.flatMap((vertical) => vertical.rateLimitedInternalApiRules ?? []),
  ],
});
