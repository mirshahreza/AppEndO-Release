import { tokenLegacyOptionalProductStem } from './verticalFootprintTokens.mjs';

/** Whole-word replace for legacy optional-product manifest stem → neutral id. */
export function scrubLegacyOptionalProductStem(text) {
  const stem = tokenLegacyOptionalProductStem();
  const esc = stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return text.replace(new RegExp(`\\b${esc}\\b`, 'gi'), 'optional-product');
}