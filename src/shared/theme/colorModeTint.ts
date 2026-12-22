/**
 * Colors people store in data (status color, conditional cell fill) are picked on a white page.
 * These keep them as they are in Light and move them toward the mode in Dim / Dark (index.css :root, colorModes.css).
 */

/** Stored color used as text: lightened in Dim / Dark so it stays readable. */
export const storedColorAsInk = (color: string): string => `color-mix(in srgb, ${color} var(--ink-keep, 100%), white)`;

/** Stored pale fill behind normal text: a quiet wash of the same hue in Dim / Dark. */
export const storedColorAsFill = (color: string): string => `color-mix(in srgb, ${color} var(--fill-keep, 100%), var(--color-white))`;
