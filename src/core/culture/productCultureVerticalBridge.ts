/**
 * Platform repo: product-specific culture overlays are not bundled in source.
 */
import type { CultureTranslationLayer } from './cultureTranslationLayers';

export const primaryVerticalUsOverlay: CultureTranslationLayer = {};
export const primaryVerticalIrOverlay: CultureTranslationLayer = {};
export const primaryVerticalIqOverlay: CultureTranslationLayer = {};

export const secondaryVerticalCultureModule = {
  englishKeys: {} as CultureTranslationLayer,
  irOverlay: {} as CultureTranslationLayer,
};