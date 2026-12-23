/**
 * Neutral tone owner (ui-design-system §1 Tier 3, #116).
 *
 * The one place literal neutral classes (white / slate) may be written. Pages and features
 * use these constants instead of `text-slate-500`, `bg-white`, … so step 7 (Light / Dim / Dark)
 * can move every neutral behind CSS variables by changing this file only.
 * The UI style guard (`neutral-literal`) exempts this file and counts literals everywhere else.
 */

/** Headings and identifiers on a neutral surface. */
export const TEXT_STRONG_CLASS = 'text-slate-800';
/** Body copy. */
export const TEXT_DEFAULT_CLASS = 'text-slate-700';
/** Secondary copy: descriptions, question text. */
export const TEXT_SECONDARY_CLASS = 'text-slate-600';
/** Hints, captions, counts. */
export const TEXT_MUTED_CLASS = 'text-slate-500';
/** Meta labels, loading and empty-state lines, de-emphasized prefixes. Readable text, so never lighter than AA (slate-400 is 2.6:1). */
export const TEXT_SUBTLE_CLASS = 'text-slate-500';

/** Card / panel fill. */
export const SURFACE_BG_CLASS = 'bg-white';
/** Recessed preview well behind a sample (pickers). */
export const SURFACE_WELL_BG_CLASS = 'bg-slate-100';
/** Default border color for cards and panels. */
export const BORDER_DEFAULT_CLASS = 'border-slate-200';
/** Light border for nested lists inside a card. */
export const BORDER_SUBTLE_CLASS = 'border-slate-100';
/** Row dividers inside a nested list. */
export const DIVIDE_SUBTLE_CLASS = 'divide-slate-100';

/** Neutral badge / chip tone (pair with a badge base class). */
export const NEUTRAL_BADGE_TONE_CLASS = 'border-slate-200 bg-slate-50 text-slate-600';
