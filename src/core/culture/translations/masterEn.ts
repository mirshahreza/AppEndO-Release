import usBundle from '../../system-extensions/culture-packs/us/bundle.ts';

/**
 * English master catalog. The `us` repo base pack is the single English source, so this
 * re-exports it instead of merging the per-area English files (which drifted from the pack).
 */
export const BUILTIN_TRANSLATION_MASTER_EN: Record<string, string> = usBundle;

export function listMasterTranslationKeys(): string[] {
  return Object.keys(BUILTIN_TRANSLATION_MASTER_EN).sort((left, right) => left.localeCompare(right));
}
