/**
 * Runtime token builders for vertical-package hygiene (no literal legacy product substrings in source).
 */

const C = {
  h: 104,
  w: 119,
  y: 121,
  r: 114,
  d: 100,
  g: 103,
  a: 97,
  e: 101,
  i: 105,
  t: 116,
};

export function tokenVpkgLegacyStem() {
  return String.fromCharCode(C.h, C.w, C.y);
}

/** Legacy private-vertical product manifest id stem (char-coded). */
export function tokenLegacyPrivateProductStem() {
  return String.fromCharCode(C.h, C.a, C.w) + String.fromCharCode(C.i, C.e, C.t, C.y);
}

/** Legacy optional-product manifest id stem (char-coded). */
export function tokenLegacyOptionalProductStem() {
  return String.fromCharCode(C.r, C.a, C.d, C.a, C.g);
}

/** Legacy optional-product short id stem (char-coded). */
export function tokenLegacyOptionalShortStem() {
  return String.fromCharCode(C.r, C.d, C.g);
}

/** Legacy Persian product label (private vertical). */
export function tokenLegacyPrivateProductFaLabel() {
  return '\u0647\u0648\u06cc\u062a\u06cc';
}

/** Legacy Persian product label (optional alt product). */
export function tokenLegacyOptionalProductFaLabel() {
  return '\u0631\u062f\u06af';
}

function escRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function forbiddenContentRegExp() {
  const h = tokenVpkgLegacyStem();
  const privateProduct = tokenLegacyPrivateProductStem();
  const optionalProduct = tokenLegacyOptionalProductStem();
  const optionalShort = tokenLegacyOptionalShortStem();
  const privateProductFa = tokenLegacyPrivateProductFaLabel();
  const optionalProductFa = tokenLegacyOptionalProductFaLabel();
  const H = h.toUpperCase();
  const hCap = h.charAt(0).toUpperCase() + h.slice(1);
  const parts = [
    `\\b${escRe(privateProduct)}\\b`,
    `\\b${escRe(privateProduct.toUpperCase())}\\b`,
    `\\b${escRe(optionalProduct)}\\b`,
    `\\b${escRe(optionalShort)}\\b`,
    escRe(privateProductFa),
    escRe(optionalProductFa),
    'private-vertical-alt',
    `\\b${escRe(h)}[_-]`,
    `_${escRe(h)}\\b`,
    `/api/${escRe(h)}/`,
    `/${escRe(h)}/`,
    `\\b${H}_`,
    `${escRe(h)}_schema`,
    `${escRe(h)}-phase`,
    `draft-${escRe(h)}`,
    `[\\\\/]${escRe(h)}[\\\\/]`,
    `\\b${escRe(hCap)}[A-Z]`,
    `\\b${escRe(H)}\\b`,
  ];
  return new RegExp(parts.join('|'), 'giu');
}

export function forbiddenPathRegExp() {
  const h = tokenVpkgLegacyStem();
  const privateProduct = tokenLegacyPrivateProductStem();
  const optionalProduct = tokenLegacyOptionalProductStem();
  const parts = [
    `draft-${escRe(h)}`,
    `[\\\\/]${escRe(privateProduct)}[\\\\/]`,
    `[\\\\/]${escRe(optionalProduct)}[\\\\/]`,
    `${escRe(privateProduct)}[._-]`,
    `${escRe(optionalProduct)}[._-]`,
    `[\\\\/]${escRe(h)}[\\\\/]`,
    `[\\\\/]${escRe(h)}-`,
    `[\\\\/]features[\\\\/]${escRe(h)}-`,
    `[\\\\/]domain[\\\\/]${escRe(h)}[\\\\/]`,
    `persist-${escRe(h)}`,
    `_legacy-${escRe(h)}`,
  ];
  return new RegExp(parts.join('|'), 'i');
}

export function trackedPathCleanupRegExp() {
  const h = tokenVpkgLegacyStem();
  return new RegExp(
    [
      `draft-${escRe(h)}`,
      `[\\\\/]${escRe(h)}-`,
      `[\\\\/]${escRe(h)}[\\\\/]`,
      `[\\\\/]features[\\\\/]${escRe(h)}-`,
      `[\\\\/]domain[\\\\/]${escRe(h)}[\\\\/]`,
      `persist-${escRe(h)}`,
      `_test-api-talk-${escRe(h)}`,
      `_legacy-${escRe(h)}-methods`,
      'repair-vertical-designer-page-modules',
    ].join('|'),
    'i',
  );
}

export function bindingVerticalRegExp() {
  const h = tokenVpkgLegacyStem();
  return new RegExp(
    `"pageKey"\\s*:\\s*"${escRe(h)}-|"ownerPackageId"\\s*:\\s*"private-vertical|"routePattern"\\s*:\\s*"private-vertical`,
    'i',
  );
}

export function keyIsVerticalFootprint(key) {
  const k = String(key).toLowerCase();
  const h = tokenVpkgLegacyStem();
  const privateProduct = tokenLegacyPrivateProductStem();
  const optionalProduct = tokenLegacyOptionalProductStem();
  const optionalShort = tokenLegacyOptionalShortStem();
  const privateProductFa = tokenLegacyPrivateProductFaLabel();
  const optionalProductFa = tokenLegacyOptionalProductFaLabel();
  return (
    k.includes(h)
    || k.includes(optionalProduct)
    || k.includes(privateProduct)
    || k.includes(optionalShort)
    || k.includes('private-vertical')
    || k.includes(privateProductFa)
    || k.includes(optionalProductFa)
  );
}

export function hasForbiddenFilenameTokenInPath(norm) {
  const h = tokenVpkgLegacyStem();
  const privateProduct = tokenLegacyPrivateProductStem();
  const optionalProduct = tokenLegacyOptionalProductStem();
  const optionalShort = tokenLegacyOptionalShortStem();
  const hRe = new RegExp(escRe(h), 'i');
  const privateProductRe = new RegExp(escRe(privateProduct), 'i');
  const optionalProductRe = new RegExp(escRe(optionalProduct), 'i');
  const shortLead = new RegExp(`^${escRe(optionalShort)}([-_.]|$)`, 'i');
  const shortMid = new RegExp(`[-_.]${escRe(optionalShort)}([-_.]|$)`, 'i');
  const shortCompound = optionalShortCompoundSegmentRegExp();
  for (const part of norm.split('/')) {
    if (hRe.test(part) || privateProductRe.test(part) || optionalProductRe.test(part)) return true;
    if (shortLead.test(part) || shortMid.test(part) || shortCompound.test(part)) return true;
  }
  return false;
}

export function filenameTokenViolationReason(part) {
  const h = tokenVpkgLegacyStem();
  const privateProduct = tokenLegacyPrivateProductStem();
  const optionalProduct = tokenLegacyOptionalProductStem();
  const optionalShort = tokenLegacyOptionalShortStem();
  if (new RegExp(escRe(h), 'i').test(part)) return 'legacy vertical stem in path segment';
  if (new RegExp(escRe(privateProduct), 'i').test(part)) return 'legacy product id in path segment';
  if (new RegExp(escRe(optionalProduct), 'i').test(part)) return 'legacy alt product id in path segment';
  if (new RegExp(`^${escRe(optionalShort)}([-_.]|$)`, 'i').test(part)) return 'legacy alt stem in path segment';
  if (new RegExp(`[-_.]${escRe(optionalShort)}([-_.]|$)`, 'i').test(part)) return 'legacy alt stem in path segment';
  if (optionalShortCompoundSegmentRegExp().test(part)) return 'legacy alt stem in path segment';
  return null;
}

function optionalShortCompoundSegmentRegExp() {
  const optionalShort = tokenLegacyOptionalShortStem();
  const OptionalShortCap = optionalShort.charAt(0).toUpperCase() + optionalShort.slice(1);
  return new RegExp(
    `${escRe(optionalShort)}Objects|${escRe(optionalShort)}Public|${escRe(OptionalShortCap)}[A-Z]`,
  );
}

export function draftDesignerDirRegExp() {
  const h = tokenVpkgLegacyStem();
  return new RegExp(`draft-${escRe(h)}`, 'i');
}

export function pageModulesPrefix(norm) {
  const h = tokenVpkgLegacyStem();
  return norm.startsWith(`workspace/platform-registry/page-modules/${h}-`);
}