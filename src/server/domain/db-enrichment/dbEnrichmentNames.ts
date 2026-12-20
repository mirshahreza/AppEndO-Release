/** #112 Phase 4 — word rules shared by domain grouping and the glossary. */

/** English plural endings, enough for names and terms: orders → order, categories → category, statuses → status. */
export const singularToken = (token: string): string => {
  if (token.length <= 3) return token;
  if (token.endsWith('ies')) return `${token.slice(0, -3)}y`;
  if (/(?:ss|us|x|z|ch|sh)es$/.test(token)) return token.slice(0, -2);
  if (token.endsWith('s') && !/(?:ss|us|is)$/.test(token)) return token.slice(0, -1);
  return token;
};

/** The key two spellings of one term share: lower case, single spaces, the last word singular (Attachments = attachment). */
export const termKeyOf = (term: string): string => {
  const words = term.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length > 0) words[words.length - 1] = singularToken(words[words.length - 1]);
  return words.join(' ');
};
