import { describe, expect, it } from 'vitest';
import {
  TYPE_BODY_CLASS,
  TYPE_CAPTION_CLASS,
  TYPE_EYEBROW_CLASS,
  TYPE_FIELD_LABEL_CLASS,
  TYPE_FIELD_VALUE_CLASS,
  TYPE_IDENTIFIER_CLASS,
  TYPE_PAGE_TITLE_CLASS,
  TYPE_SECTION_TITLE_CLASS,
} from '../typographyRoles';

const ROLES = [
  TYPE_PAGE_TITLE_CLASS,
  TYPE_SECTION_TITLE_CLASS,
  TYPE_IDENTIFIER_CLASS,
  TYPE_BODY_CLASS,
  TYPE_FIELD_LABEL_CLASS,
  TYPE_FIELD_VALUE_CLASS,
  TYPE_EYEBROW_CLASS,
  TYPE_CAPTION_CLASS,
];

describe('typographyRoles (#116 ramp 20 / 16 / 14 / 12)', () => {
  it('keeps the studio ramp on named roles', () => {
    expect(TYPE_PAGE_TITLE_CLASS).toBe('text-xl font-bold tracking-tight');
    expect(TYPE_SECTION_TITLE_CLASS).toBe('text-base font-semibold');
    expect(TYPE_IDENTIFIER_CLASS).toBe('font-mono text-xs font-normal');
    expect(TYPE_BODY_CLASS).toBe('text-sm font-normal');
    expect(TYPE_FIELD_LABEL_CLASS).toBe('text-sm font-normal');
    expect(TYPE_FIELD_VALUE_CLASS).toBe('font-semibold text-slate-900');
    expect(TYPE_EYEBROW_CLASS).toBe('text-xs font-semibold uppercase tracking-wider');
    expect(TYPE_CAPTION_CLASS).toBe('text-xs font-normal');
  });

  it('uses only the four sizes and the three weights', () => {
    for (const role of ROLES) {
      expect(role).not.toMatch(/text-\[\d+px\]|font-medium/);
      const sizes = role.match(/\btext-(xs|sm|base|lg|xl|2xl)\b/g) ?? [];
      for (const size of sizes) expect(['text-xs', 'text-sm', 'text-base', 'text-xl']).toContain(size);
    }
  });
});
