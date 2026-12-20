/**
 * Productive UI type ramp (docs/standards/ui-design-system.md §2, owner decision 2 in #116):
 * four sizes 20 / 16 / 14 / 12 and three weights 400 / 600 / 700. 10px, 11px and 500 are retired.
 * html/body stay at the browser 16px root — never shrink rem globally.
 * Consume these roles; do not pick ad-hoc text-* sizes for the same job.
 */

/** Page title — 20px / 700. Dialog primary headers use the same size (DIALOG_PRIMARY_HEADER_TITLE_CLASS). */
export const TYPE_PAGE_TITLE_CLASS = 'text-xl font-bold tracking-tight';

/** Subtitle: panel / dialog subsection, human card title, named group header — 16px / 600. */
export const TYPE_SECTION_TITLE_CLASS = 'text-base font-semibold';

/** Table names, function names, slugs, PK tokens — 12px / 400 mono. */
export const TYPE_IDENTIFIER_CLASS = 'font-mono text-xs font-normal';

/** Form body and default reading copy — 14px / 400. */
export const TYPE_BODY_CLASS = 'text-sm font-normal';

/** Form field labels — 14px / 400. */
export const TYPE_FIELD_LABEL_CLASS = 'text-sm font-normal';

/** Input, select, and readonly field values — semibold for scanability. */
export const TYPE_FIELD_VALUE_CLASS = 'font-semibold text-slate-900';

/** FormSection / grouping headers — 12px / 600 uppercase. Never a field label. */
export const TYPE_EYEBROW_CLASS = 'text-xs font-semibold uppercase tracking-wider';

/** Caption / meta: timestamps, helper text, badges and counts — 12px / 400. Never semibold. */
export const TYPE_CAPTION_CLASS = 'text-xs font-normal';
