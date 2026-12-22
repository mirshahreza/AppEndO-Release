/**
 * Parts of a sentence that are code, not prose: text between backticks, a run of `{{...}}` template marks,
 * a `{ key: value }` example and a reference such as `@NODE:previous.list`.
 */
const CODE_RUN = /`([^`]+)`|\{\{[^{}]*\}\}(?:[^\s{}]*\{\{[^{}]*\}\})*|\{ [^{}]*\}|@[A-Z][A-Z_]*(?::[\w-]+(?:\.[\w-]+)*)?/g;

/** Keeps code reading left to right inside a right-to-left sentence; the backticks themselves are dropped. */
export const isolateCode = (text: string): string =>
  text.replace(CODE_RUN, (run: string, quoted?: string) => `\u2066${quoted ?? run}\u2069`);

/** Keeps one name or value together, in its own direction, inside a sentence of the other direction. */
export const isolateValue = (value: string): string => `\u2068${value}\u2069`;
