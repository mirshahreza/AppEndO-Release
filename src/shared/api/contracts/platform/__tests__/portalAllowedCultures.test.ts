import { describe, expect, it } from 'vitest';
import {
  isCultureAllowedForPortal,
  normalizePortalAllowedCultures,
  resolvePortalFallbackCulture,
  validatePortalAllowedCulturesField,
} from '../portalAllowedCultures';
import { validateExperienceManifest } from '../experienceManifest';

describe('portalAllowedCultures', () => {
  it('normalizes ids and treats empty as all cultures', () => {
    expect(normalizePortalAllowedCultures([' US ', 'iq', 'us', 'x', 7])).toEqual(['us', 'iq']);
    expect(normalizePortalAllowedCultures([])).toBeNull();
    expect(normalizePortalAllowedCultures(null)).toBeNull();
    expect(normalizePortalAllowedCultures('us')).toBeNull();
  });

  it('validates the manifest field', () => {
    expect(validatePortalAllowedCulturesField(undefined)).toBeNull();
    expect(validatePortalAllowedCulturesField(null)).toBeNull();
    expect(validatePortalAllowedCulturesField(['us', 'iq'])).toBeNull();
    expect(validatePortalAllowedCulturesField('us')).toMatch(/must be an array/);
    expect(validatePortalAllowedCulturesField(['us', '1'])).toMatch(/allowedCultures\[1\]/);
  });

  it('checks whether a culture is allowed', () => {
    expect(isCultureAllowedForPortal(null, 'ir')).toBe(true);
    expect(isCultureAllowedForPortal(['us', 'iq'], 'ir')).toBe(false);
    expect(isCultureAllowedForPortal(['us', 'iq'], 'iq')).toBe(true);
  });

  it('picks the fallback culture', () => {
    expect(resolvePortalFallbackCulture(['iq', 'us'], ['us', 'ir', 'iq'], 'us')).toBe('us');
    expect(resolvePortalFallbackCulture(['iq'], ['us', 'ir', 'iq'], 'us')).toBe('iq');
    expect(resolvePortalFallbackCulture(['de'], ['us'], 'us')).toBeNull();
    expect(resolvePortalFallbackCulture(null, ['us'], 'us')).toBeNull();
  });
});

describe('validateExperienceManifest allowedCultures', () => {
  const basePortal = {
    segment: 'private-vertical',
    name: 'private-vertical',
    shellKey: 'private-vertical',
    enabled: true,
    pages: [],
  };

  const findPortal = (result: ReturnType<typeof validateExperienceManifest>) => (
    result.valid ? result.manifest.portals.find((portal) => portal.segment === 'private-vertical') : undefined
  );

  it('keeps a normalized list on shell portals', () => {
    const result = validateExperienceManifest(
      { id: 'admin', cultureId: 'us', portals: [{ ...basePortal, allowedCultures: ['US', 'iq'] }] },
      { requireBuiltInPortals: false },
    );
    expect(result.valid).toBe(true);
    expect(findPortal(result)?.allowedCultures).toEqual(['us', 'iq']);
  });

  it('omits the key when the manifest does not send it', () => {
    const result = validateExperienceManifest(
      { id: 'admin', cultureId: 'us', portals: [basePortal] },
      { requireBuiltInPortals: false },
    );
    expect(result.valid).toBe(true);
    expect(findPortal(result)).toBeDefined();
    expect(findPortal(result) && 'allowedCultures' in findPortal(result)!).toBe(false);
  });

  it('rejects invalid ids', () => {
    const result = validateExperienceManifest(
      { id: 'admin', cultureId: 'us', portals: [{ ...basePortal, allowedCultures: ['Us!'] }] },
      { requireBuiltInPortals: false },
    );
    expect(result.valid).toBe(false);
  });
});
