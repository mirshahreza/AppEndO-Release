import { describe, expect, it } from 'vitest';
import {
  isCultureAllowedForPortal,
  normalizePortalAllowedCultures,
  normalizePortalDefaultCulture,
  resolvePortalDefaultCulture,
  validatePortalAllowedCulturesField,
  validatePortalDefaultCultureField,
} from '../portalAllowedCultures';
import { validateExperienceManifest, validatePortalSegmentSlug } from '../experienceManifest';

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

  it('picks the portal default culture in order', () => {
    const enabled = ['us', 'ir', 'iq'];
    // portal default first
    expect(resolvePortalDefaultCulture({ defaultCulture: 'ir' }, enabled, 'us')).toBe('ir');
    expect(resolvePortalDefaultCulture({ allowedCultures: ['iq', 'ir'], defaultCulture: 'ir' }, enabled, 'us')).toBe('ir');
    // then the app default, when allowed
    expect(resolvePortalDefaultCulture({}, enabled, 'us')).toBe('us');
    expect(resolvePortalDefaultCulture({ allowedCultures: ['iq', 'us'] }, enabled, 'us')).toBe('us');
    // then the first allowed enabled culture
    expect(resolvePortalDefaultCulture({ allowedCultures: ['iq'] }, enabled, 'us')).toBe('iq');
    expect(resolvePortalDefaultCulture({ allowedCultures: ['de', 'iq'] }, enabled, 'us')).toBe('iq');
    // a disabled or locked portal default is skipped
    expect(resolvePortalDefaultCulture({ defaultCulture: 'de' }, enabled, 'us')).toBe('us');
    expect(resolvePortalDefaultCulture({ allowedCultures: ['iq'], defaultCulture: 'ir' }, enabled, 'us')).toBe('iq');
    // nothing qualifies
    expect(resolvePortalDefaultCulture({ allowedCultures: ['de'] }, ['us'], 'us')).toBeNull();
  });

  it('normalizes and validates the default culture', () => {
    expect(normalizePortalDefaultCulture(' IR ')).toBe('ir');
    expect(normalizePortalDefaultCulture('')).toBeNull();
    expect(normalizePortalDefaultCulture(7)).toBeNull();
    expect(validatePortalDefaultCultureField(undefined, null)).toBeNull();
    expect(validatePortalDefaultCultureField(null, null)).toBeNull();
    expect(validatePortalDefaultCultureField('ir', null)).toBeNull();
    expect(validatePortalDefaultCultureField('ir', ['ir', 'us'])).toBeNull();
    expect(validatePortalDefaultCultureField('ir', ['us'])).toMatch(/allowed cultures/);
    expect(validatePortalDefaultCultureField('I!', null)).toMatch(/must match/);
  });
});

describe('validatePortalSegmentSlug culture ids', () => {
  it('rejects a segment that equals a culture id', () => {
    expect(validatePortalSegmentSlug('ir', ['us', 'ir'])).toMatch(/culture id/);
    expect(validatePortalSegmentSlug('crm', ['us', 'ir'])).toBeNull();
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

  it('keeps a default culture that is allowed', () => {
    const result = validateExperienceManifest(
      {
        id: 'admin',
        cultureId: 'us',
        portals: [{ ...basePortal, allowedCultures: ['us', 'iq'], defaultCulture: 'IQ' }],
      },
      { requireBuiltInPortals: false },
    );
    expect(result.valid).toBe(true);
    expect(findPortal(result)?.defaultCulture).toBe('iq');
  });

  it('rejects a default culture outside the allowed list', () => {
    const result = validateExperienceManifest(
      {
        id: 'admin',
        cultureId: 'us',
        portals: [{ ...basePortal, allowedCultures: ['us'], defaultCulture: 'ir' }],
      },
      { requireBuiltInPortals: false },
    );
    expect(result.valid).toBe(false);
  });
});
