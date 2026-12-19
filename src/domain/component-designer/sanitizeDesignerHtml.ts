import DOMPurify, { type Config, type UponSanitizeAttributeHook } from 'isomorphic-dompurify';

const DESIGNER_HTML_PURIFY_CONFIG: Config = {
  USE_PROFILES: { html: true },
  ADD_ATTR: ['style', 'target', 'rel', 'colspan', 'rowspan', 'data-type', 'data-checked', 'dir'],
};

/**
 * DOMPurify 3.5 dropped ALLOWED_STYLES. Keep the editor's previous allow-list
 * (color, background-color, text-align) by rewriting the style attribute.
 */
const STYLE_VALUE_RULES: Record<string, readonly RegExp[]> = {
  color: [/^#[0-9a-f]{3,8}$/i, /^rgb\(/i, /^rgba\(/i],
  'background-color': [/^#[0-9a-f]{3,8}$/i, /^rgb\(/i, /^rgba\(/i],
  'text-align': [/^(left|right|center|justify)$/],
};

const keepDesignerStyle = (value: string): string => {
  const kept: string[] = [];
  for (const chunk of value.split(';')) {
    const piece = chunk.trim();
    if (!piece) continue;
    const colon = piece.indexOf(':');
    if (colon <= 0) continue;
    const property = piece.slice(0, colon).trim().toLowerCase();
    const rawValue = piece.slice(colon + 1).trim();
    const rules = STYLE_VALUE_RULES[property];
    if (!rules || !rules.some((rule) => rule.test(rawValue))) continue;
    kept.push(`${property}: ${rawValue}`);
  }
  return kept.join('; ');
};

const uponSanitizeDesignerAttribute: UponSanitizeAttributeHook = (_node, data) => {
  if (data.attrName !== 'style') return;
  const next = keepDesignerStyle(data.attrValue);
  if (!next) {
    data.keepAttr = false;
    return;
  }
  data.attrValue = next;
};

/**
 * Sanitize HTML from the designer rich text editor before canvas preview, runtime, or TSX export.
 * Strips script tags, event handlers, and other XSS vectors while preserving safe markup.
 */
export const sanitizeDesignerHtml = (html: string): string => {
  if (typeof html !== 'string' || html.length === 0) {
    return '';
  }

  DOMPurify.addHook('uponSanitizeAttribute', uponSanitizeDesignerAttribute);
  try {
    return DOMPurify.sanitize(html, DESIGNER_HTML_PURIFY_CONFIG);
  } finally {
    DOMPurify.removeHook('uponSanitizeAttribute', uponSanitizeDesignerAttribute);
  }
};
