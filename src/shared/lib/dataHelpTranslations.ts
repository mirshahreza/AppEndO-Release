import { sanitizeLatinSlugInput } from './latinSlug';

export const DATA_HELP_KEY_PREFIX = 'data.help.';

export function dataHelpColumnKey(objectName: string, columnName: string): string {
  const object = sanitizeLatinSlugInput(objectName.trim());
  const column = sanitizeLatinSlugInput(columnName.trim());
  return `${DATA_HELP_KEY_PREFIX}${object}.column.${column}`;
}

export function dataHelpRelationKey(objectName: string, relationKey: string): string {
  const object = sanitizeLatinSlugInput(objectName.trim());
  const relation = sanitizeLatinSlugInput(relationKey.trim());
  return `${DATA_HELP_KEY_PREFIX}${object}.relation.${relation}`;
}

function dataHelpGroupSlug(groupName: string): string {
  const spaced = groupName
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return sanitizeLatinSlugInput(spaced);
}

export function dataHelpGroupKey(objectName: string, groupName: string): string {
  const object = sanitizeLatinSlugInput(objectName.trim());
  const group = dataHelpGroupSlug(groupName);
  return `${DATA_HELP_KEY_PREFIX}${object}.group.${group}`;
}

export function isDataHelpTranslationKey(key: string): boolean {
  return key.startsWith(DATA_HELP_KEY_PREFIX);
}

export type TranslationLookup = (
  key: string,
  options?: { missing?: 'warn' | 'silent' },
) => string;

/** Resolve end-user help for the active culture; empty when missing. */
export function resolveDataHelp(t: TranslationLookup | undefined, key: string): string | undefined {
  if (!t || !key.trim()) {
    return undefined;
  }
  const translated = t(key.trim(), { missing: 'silent' }).trim();
  if (!translated || translated === key.trim()) {
    return undefined;
  }
  return translated;
}

const MARKDOWN_DIR_COMMENT_PATTERN = /<!--\s*markdown-dir:\s*(?:ltr|rtl|auto)\s*-->/gi;

/** Plain text for page-guide bubbles from simple markdown bodies. */
export function stripSimpleMarkdownForPageGuide(markdown: string): string {
  const stripped = markdown
    .replace(MARKDOWN_DIR_COMMENT_PATTERN, '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[#>*_\[\]()!-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return stripped;
}