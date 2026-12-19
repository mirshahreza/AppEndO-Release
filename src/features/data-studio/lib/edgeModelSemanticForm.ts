import {
  EDGE_MODEL_SEMANTIC_LANGUAGES,
  normalizeEdgeModelSemantic,
  type EdgeModelDefinition,
  type EdgeModelSemantic,
  type EdgeModelSemanticColumn,
  type EdgeModelSemanticLanguage,
  type EdgeModelSemanticSynonyms,
} from '../../../shared/api/contracts/data-api';
import type { DbEnrichmentDocumentationObject } from '../../../shared/api/contracts/db-enrichment';

/**
 * Form state of the "Meaning for the assistant" dialog (#31 decision 16). Synonyms are typed comma
 * separated (Latin or Arabic comma), enum samples semicolon separated (a meaning may hold commas).
 */

export type SemanticSynonymsForm = Record<EdgeModelSemanticLanguage, string>;

export type SemanticColumnForm = {
  description: string;
  synonyms: SemanticSynonymsForm;
  enumSamples: string;
  personal: boolean;
};

export type SemanticRelationshipForm = {
  column: string;
  model: string;
  targetColumn: string;
  description: string;
};

export type EdgeModelSemanticForm = {
  description: string;
  synonyms: SemanticSynonymsForm;
  columns: Record<string, SemanticColumnForm>;
  relationships: SemanticRelationshipForm[];
};

/** Latin comma or Arabic comma (U+060C). */
const SYNONYM_SEPARATOR = /[,\u060C]/;
const ENUM_SAMPLE_SEPARATOR = /[;\n]/;

export const splitTerms = (text: string, separator: RegExp = SYNONYM_SEPARATOR): string[] => (
  text.split(separator).map((term) => term.trim()).filter(Boolean)
);

const synonymsToForm = (synonyms: EdgeModelSemanticSynonyms | undefined): SemanticSynonymsForm => ({
  fa: (synonyms?.fa ?? []).join(', '),
  en: (synonyms?.en ?? []).join(', '),
  ar: (synonyms?.ar ?? []).join(', '),
});

const formToSynonyms = (form: SemanticSynonymsForm): EdgeModelSemanticSynonyms => {
  const synonyms: EdgeModelSemanticSynonyms = {};
  for (const language of EDGE_MODEL_SEMANTIC_LANGUAGES) {
    const terms = splitTerms(form[language]);
    if (terms.length > 0) synonyms[language] = terms;
  }
  return synonyms;
};

export const emptySemanticColumnForm = (): SemanticColumnForm => ({
  description: '',
  synonyms: { fa: '', en: '', ar: '' },
  enumSamples: '',
  personal: false,
});

const columnToForm = (column: EdgeModelSemanticColumn | undefined): SemanticColumnForm => ({
  description: column?.description ?? '',
  synonyms: synonymsToForm(column?.synonyms),
  enumSamples: (column?.enumSamples ?? []).join('; '),
  personal: column?.personal === true,
});

export const semanticToForm = (
  semantic: EdgeModelSemantic | undefined,
  columnNames: readonly string[],
): EdgeModelSemanticForm => ({
  description: semantic?.description ?? '',
  synonyms: synonymsToForm(semantic?.synonyms),
  columns: Object.fromEntries(columnNames.map((name) => [name, columnToForm(semantic?.columns?.[name])])),
  relationships: (semantic?.relationships ?? []).map((relationship) => ({
    column: relationship.column,
    model: relationship.references.model,
    targetColumn: relationship.references.column,
    description: relationship.description ?? '',
  })),
});

/** The layer to save; null clears it. Relationship rows not filled in completely are left out. */
export const formToSemantic = (form: EdgeModelSemanticForm): EdgeModelSemantic | null => (
  normalizeEdgeModelSemantic({
    description: form.description,
    synonyms: formToSynonyms(form.synonyms),
    columns: Object.fromEntries(Object.entries(form.columns).map(([name, column]) => [name, {
      description: column.description,
      synonyms: formToSynonyms(column.synonyms),
      enumSamples: splitTerms(column.enumSamples, ENUM_SAMPLE_SEPARATOR),
      personal: column.personal,
    }])),
    relationships: form.relationships
      .filter((row) => row.column && row.model && row.targetColumn)
      .map((row) => ({
        column: row.column,
        references: { model: row.model, column: row.targetColumn },
        description: row.description,
      })),
  }) ?? null
);

export const isSemanticColumnFormFilled = (column: SemanticColumnForm | undefined): boolean => Boolean(
  column && (
    column.description.trim()
    || column.enumSamples.trim()
    || column.personal
    || EDGE_MODEL_SEMANTIC_LANGUAGES.some((language) => column.synonyms[language].trim())
  ),
);

/**
 * Fills what is still empty from DB enrichment's documentation of the table: the table purpose,
 * column meanings, value glossaries as enum samples, and relations to modeled peer tables.
 * Nothing already written is replaced.
 */
export const fillSemanticFormFromEnrichment = (
  form: EdgeModelSemanticForm,
  documented: DbEnrichmentDocumentationObject,
  peerModels: ReadonlyArray<Pick<EdgeModelDefinition, 'id' | 'objectName' | 'columns'>>,
): { form: EdgeModelSemanticForm; filled: number } => {
  let filled = 0;
  const next: EdgeModelSemanticForm = {
    ...form,
    columns: { ...form.columns },
    relationships: [...form.relationships],
  };
  if (!next.description.trim() && documented.purpose?.trim()) {
    next.description = documented.purpose.trim();
    filled += 1;
  }
  for (const column of documented.columns) {
    const current = next.columns[column.name];
    if (!current) continue;
    const patch: Partial<SemanticColumnForm> = {};
    if (!current.description.trim() && column.meaning?.trim()) patch.description = column.meaning.trim();
    if (!current.enumSamples.trim() && column.valueGlossary?.length) {
      patch.enumSamples = column.valueGlossary
        .map((entry) => (entry.meaning.trim() ? `${entry.value} = ${entry.meaning.trim()}` : entry.value))
        .filter((sample) => sample.trim())
        .join('; ');
    }
    if (Object.keys(patch).length > 0) {
      next.columns[column.name] = { ...current, ...patch };
      filled += Object.keys(patch).length;
    }
  }
  for (const relation of documented.relations) {
    if (!next.columns[relation.fromColumn]) continue;
    const target = peerModels.find((peer) => peer.objectName.toLowerCase() === relation.toTable.toLowerCase());
    if (!target || !target.columns.some((column) => column.name === relation.toColumn)) continue;
    const exists = next.relationships.some((row) => (
      row.column === relation.fromColumn && row.model === target.id && row.targetColumn === relation.toColumn
    ));
    if (exists) continue;
    next.relationships.push({
      column: relation.fromColumn,
      model: target.id,
      targetColumn: relation.toColumn,
      description: relation.intent.trim(),
    });
    filled += 1;
  }
  return { form: next, filled };
};
