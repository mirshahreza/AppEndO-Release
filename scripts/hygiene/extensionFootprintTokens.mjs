/**
 * Hygiene tokens for packages that ship only as installed ZIPs (never in the platform tree).
 * Names are char-coded so this file carries no literal package name; the guard checks
 * every tracked path and text file against them.
 */

const fromCodes = (...codes) => String.fromCharCode(...codes);

/** Stems of retired platform-hosted packages (char-coded). */
const STEMS = {
  s1: fromCodes(99, 109, 115),
  s2: fromCodes(118, 111, 116, 105, 110, 103),
  s3: fromCodes(98, 97, 108, 108, 111, 116),
  s4: fromCodes(114, 101, 109, 111, 116, 101),
  s5: fromCodes(104, 117, 98),
  s6: fromCodes(101, 120, 116, 101, 110, 115, 105, 111, 110),
  s7: fromCodes(99, 111, 110, 116, 101, 110, 116),
  s8: fromCodes(101, 100, 105, 116, 111, 114, 105, 97, 108),
  s9: fromCodes(102, 105, 108, 101),
  s10: fromCodes(115, 115, 104),
  s11: fromCodes(114, 100, 112),
  s12: fromCodes(115, 102, 116, 112),
};

/** Path segments of the retired packages, for the public export leak check. */
export function retiredPackageSegments() {
  const { s1, s2, s4, s5 } = STEMS;
  return [s1, s2, `${s4}-${s5}s`, `${s4}${s5}s`];
}

const SEP = '[-_ ]?';

function packageTokenSources() {
  const { s1, s2, s3, s4, s5, s6, s7, s8, s9, s10, s11, s12 } = STEMS;
  const upper = s1.toUpperCase();
  const title = s1[0].toUpperCase() + s1.slice(1);
  const anyCase = (stem) => `[${stem[0]}${stem[0].toUpperCase()}]${stem.slice(1)}`;
  return [
    // Short stem: whole token only (a letter or digit on either side is another word).
    `(?<![A-Za-z0-9])(?:${s1}|${upper}|${title})(?![a-z0-9])`,
    `(?<![A-Za-z])${anyCase(s2)}`,
    `(?<![A-Za-z])${anyCase(s3)}`,
    `(?i:${s4}${SEP}${s5}s?)`,
    `(?i:(?:${s9}|${s10}|${s11}|${s12})${SEP}${s5}s?)(?![a-z])`,
    `(?i:${s5}${SEP}${s6})`,
    `(?i:${s7}${SEP}${s6})`,
    `(?i:${s8}${SEP}${s7})`,
  ];
}

/** JS RegExp has no inline `(?i:…)`; expand those groups into explicit case classes. */
function expandInlineIgnoreCase(source) {
  return source.replace(/\(\?i:((?:[^()]|\((?:[^()])*\))*)\)/g, (_, body) => {
    const expanded = body.replace(/[a-z]/g, (ch) => `[${ch}${ch.toUpperCase()}]`);
    return `(?:${expanded})`;
  });
}

function buildPackageTokenRegExp(flags) {
  return new RegExp(packageTokenSources().map(expandInlineIgnoreCase).join('|'), flags);
}

/** No retired package ever needs an allowlisted path in the platform tree. */
export function extensionAllowlistedPath() {
  return false;
}

export function forbiddenExtensionPathRegExp() {
  return buildPackageTokenRegExp('');
}

export function forbiddenExtensionContentRegExp() {
  return buildPackageTokenRegExp('g');
}

/** Reason when one path segment names a retired package, else null. */
export function forbiddenExtensionFilenameReason(part) {
  return buildPackageTokenRegExp('').test(part) ? 'retired package token in path' : null;
}
