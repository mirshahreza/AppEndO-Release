import type { TranslationFn } from '../../../core/culture/TranslationRuntime';
import { friendlyActionLabel } from '../components/actionCatalogUtils';

const textOr = <T extends string | undefined>(t: TranslationFn, key: string, fallback: T): string | T => {
  const text = t(key, { missing: 'silent' });
  return text === key ? fallback : text;
};

export const actionNameKey = (actionKey: string): string => `workflows.actionCatalog.${actionKey}.name`;
export const actionFieldLabelKey = (actionKey: string, field: string): string => `workflows.actionCatalog.${actionKey}.${field}.label`;
export const actionFieldDescriptionKey = (actionKey: string, field: string): string => `workflows.actionCatalog.${actionKey}.${field}.description`;

/** Translated name of an Action. An Action without a text (a package or custom one) gets a name made from its key. */
export const actionName = (t: TranslationFn, actionKey: string): string =>
  textOr(t, actionNameKey(actionKey), friendlyActionLabel(actionKey));

/** Translated label of one Action field, or the text of the Action's own schema. */
export const actionFieldLabel = (t: TranslationFn, actionKey: string | undefined, field: string, schemaText: string): string =>
  actionKey ? textOr(t, actionFieldLabelKey(actionKey, field), schemaText) : schemaText;

/** Translated description of one Action field, or the text of the Action's own schema. */
export const actionFieldDescription = (t: TranslationFn, actionKey: string | undefined, field: string, schemaText: string | undefined): string | undefined =>
  actionKey ? textOr(t, actionFieldDescriptionKey(actionKey, field), schemaText) : schemaText;
