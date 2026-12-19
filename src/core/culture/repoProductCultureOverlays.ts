import type { CultureTranslationLayer, RepoProductCultureOverlays } from './cultureTranslationLayers';
import {
  primaryVerticalIqOverlay,
  primaryVerticalIrOverlay,
  primaryVerticalUsOverlay,
  secondaryVerticalCultureModule,
} from './productCultureVerticalBridge';

type VerticalCulture = {
  englishKeys: Record<string, string>;
  irOverlay: Record<string, string>;
  usOverlay?: Record<string, string>;
  iqOverlay?: Record<string, string>;
};

/** The primary product package's overlays (empty on platform until install). */
const PRIMARY_PRODUCT_OVERLAYS: Partial<Record<string, CultureTranslationLayer>> = {
  us: primaryVerticalUsOverlay as Record<string, string>,
  ir: primaryVerticalIrOverlay as Record<string, string>,
  iq: primaryVerticalIqOverlay as Record<string, string>,
};

function readOtherVertical(): VerticalCulture {
  if (process.env.APPENDO_BUILD_PROFILE === 'private-vertical') {
    return secondaryVerticalCultureModule;
  }
  return { englishKeys: {}, irOverlay: {} };
}

const otherVertical: VerticalCulture = readOtherVertical();

export function ensureRepoProductCultureOverlaysLoaded(): Promise<void> {
  return Promise.resolve();
}

export function getRepoProductCultureOverlays(): RepoProductCultureOverlays {
  return {
    primary: PRIMARY_PRODUCT_OVERLAYS,
    vertical: {
      us: { ...otherVertical.englishKeys, ...otherVertical.usOverlay },
      ir: { ...otherVertical.englishKeys, ...otherVertical.irOverlay },
      iq: { ...otherVertical.englishKeys, ...otherVertical.iqOverlay },
    },
  };
}