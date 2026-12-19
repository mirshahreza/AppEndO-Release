import { HTTP_CHANNEL_PLACEHOLDERS } from './constants';

const PLACEHOLDER_PATTERN = /\{([a-zA-Z][a-zA-Z0-9_.-]*)\}/g;
const SECRET_PREFIX = 'secret.';

/** Every placeholder name used in a template, in order, without braces. */
export const listTemplatePlaceholders = (template: string): string[] => {
  const names: string[] = [];
  for (const match of template.matchAll(PLACEHOLDER_PATTERN)) {
    names.push(match[1]);
  }
  return names;
};

/** Placeholders in the template that are not allowed for a channel with these secret names. */
export const findUnknownPlaceholders = (template: string, secretNames: readonly string[]): string[] => {
  const allowed = new Set<string>([
    ...HTTP_CHANNEL_PLACEHOLDERS,
    ...secretNames.map((name) => `${SECRET_PREFIX}${name}`),
  ]);
  return [...new Set(listTemplatePlaceholders(template).filter((name) => !allowed.has(name)))];
};

export type TemplateEscape = (value: string) => string;

/** Replaces each `{name}` with its escaped value. Unknown names are left as they are. */
export const renderTemplate = (
  template: string,
  values: Readonly<Record<string, string>>,
  escape: TemplateEscape,
): string => template.replace(PLACEHOLDER_PATTERN, (whole, name: string) => (
  Object.prototype.hasOwnProperty.call(values, name) ? escape(values[name]) : whole
));

/** Escapes a value for the inside of a JSON string literal (the template supplies the quotes). */
export const escapeJsonStringContent: TemplateEscape = (value) => JSON.stringify(value).slice(1, -1);

export const escapeUrlComponent: TemplateEscape = (value) => encodeURIComponent(value);

export const noEscape: TemplateEscape = (value) => value;
