import { createHash } from 'node:crypto';
import { Op } from 'sequelize';
import { getDbEnrichmentTranslationModel } from './dbEnrichmentSequelizeModels';

/**
 * #112 Phase 4 — the export translation cache: a text is keyed by its hash and language, so the
 * same text is translated once and later exports read it back without a model.
 */

/** The cache key of one text: sha256 of the trimmed text. */
export const translationHashOf = (text: string): string => createHash('sha256').update(text.trim(), 'utf8').digest('hex');

const LOOKUP_CHUNK = 500;

/** Stored translations of the given hashes into one language, by hash. */
export const findTranslations = async (language: string, hashes: string[]): Promise<Map<string, string>> => {
  const found = new Map<string, string>();
  const unique = [...new Set(hashes)];
  const model = getDbEnrichmentTranslationModel();
  for (let start = 0; start < unique.length; start += LOOKUP_CHUNK) {
    const rows = await model.findAll({
      where: { language, sourceHash: { [Op.in]: unique.slice(start, start + LOOKUP_CHUNK) } },
      attributes: ['sourceHash', 'translatedText'],
    });
    for (const row of rows) found.set(row.get('sourceHash'), row.get('translatedText'));
  }
  return found;
};

export type TranslationWrite = { sourceText: string; translatedText: string };

/** Stores translations; a text another request stored meanwhile keeps the stored one. */
export const saveTranslations = async (language: string, entries: TranslationWrite[], modelId: string | null): Promise<void> => {
  if (entries.length === 0) return;
  const byHash = new Map(entries.map((entry) => [translationHashOf(entry.sourceText), entry]));
  const existing = await findTranslations(language, [...byHash.keys()]);
  const rows = [...byHash.entries()]
    .filter(([hash]) => !existing.has(hash))
    .map(([hash, entry]) => ({
      language,
      sourceHash: hash,
      sourceText: entry.sourceText.trim(),
      translatedText: entry.translatedText.trim(),
      modelId,
    }));
  if (rows.length === 0) return;
  const model = getDbEnrichmentTranslationModel();
  try {
    await model.bulkCreate(rows);
  } catch {
    // Another request stored some of them first: store the rest one by one.
    for (const row of rows) {
      try {
        await model.create(row);
      } catch {
        // Already stored.
      }
    }
  }
};
