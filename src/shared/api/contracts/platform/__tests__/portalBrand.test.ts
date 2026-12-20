import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PORTAL_ABOUT_BODY,
  DEFAULT_PORTAL_ABOUT_TITLE,
  DEFAULT_PORTAL_LOGO_URL,
  DEFAULT_PORTAL_TITLE,
  isAllowedPortalAssistantIconUrl,
  isAllowedPortalBrandLogoUrl,
  normalizePortalAssistantBrand,
  normalizePortalBrand,
  parsePortalBrandField,
  portalBrandHasCustomAbout,
  resolvePortalAssistantBrand,
  resolvePortalBrand,
  withPortalBrandDefaults,
} from '../portalBrand';
import { defaultHomePortal, defaultStudioPortal, defaultComponentAlonePortal, validateExperienceManifest } from '../experienceManifest';

describe('portal brand contract', () => {
  it('accepts a workspace portal logo path and the built-in AppEnd logo', () => {
    expect(isAllowedPortalBrandLogoUrl('/assets/workspace/portals/shop/logo.png')).toBe(true);
    expect(isAllowedPortalBrandLogoUrl('/assets/private-vertical/mark-blue.png')).toBe(true);
    expect(isAllowedPortalBrandLogoUrl('/assets/private-vertical/brand/favicon-32.png')).toBe(true);
    expect(isAllowedPortalBrandLogoUrl('/assets/private-vertical/institutes/gov.png')).toBe(true);
    expect(isAllowedPortalBrandLogoUrl('/api/vertical-product/institutes/100/logo')).toBe(true);
    expect(isAllowedPortalBrandLogoUrl(DEFAULT_PORTAL_LOGO_URL)).toBe(true);
    expect(isAllowedPortalBrandLogoUrl('https://evil.example/logo.png')).toBe(false);
    expect(isAllowedPortalBrandLogoUrl('/assets/workspace/../secret.png')).toBe(false);
  });

  it('accepts an installed package static asset as a portal logo (#163)', () => {
    expect(isAllowedPortalBrandLogoUrl('/api/packages/hawiety/assets/mark-blue')).toBe(true);
    expect(isAllowedPortalBrandLogoUrl('/api/packages/hawiety/assets/../secret')).toBe(false);
    expect(isAllowedPortalBrandLogoUrl('/api/packages/Hawiety/assets/mark-blue')).toBe(false);
  });

  it('normalizes empty brand objects to null', () => {
    expect(normalizePortalBrand({ title: '  ' })).toBeNull();
    expect(normalizePortalBrand({
      logoUrl: '/assets/workspace/portals/shop/logo.png',
      title: ' Shop ',
    })).toEqual({
      logoUrl: '/assets/workspace/portals/shop/logo.png',
      title: 'Shop',
      windowTitle: null,
      aboutTitle: null,
      aboutBody: null,
    });
  });

  it('rejects invalid brand payloads', () => {
    expect(parsePortalBrandField('nope').ok).toBe(false);
    expect(parsePortalBrandField({ logoUrl: '/elsewhere.png' }).ok).toBe(false);
    expect(parsePortalBrandField({ title: 'Shop' }).ok).toBe(true);
    expect(parsePortalBrandField({ logoUrl: DEFAULT_PORTAL_LOGO_URL }).ok).toBe(true);
  });

  it('resolves empty identity to the built-in AppEnd defaults', () => {
    const empty = resolvePortalBrand(null, 'Studio');
    expect(empty.title).toBe(DEFAULT_PORTAL_TITLE);
    expect(empty.logoUrl).toBe(DEFAULT_PORTAL_LOGO_URL);
    expect(empty.aboutTitle).toBe(DEFAULT_PORTAL_ABOUT_TITLE);
    expect(empty.aboutBody).toBe(DEFAULT_PORTAL_ABOUT_BODY);
    expect(empty.hasCustomBrand).toBe(false);
    expect(portalBrandHasCustomAbout(empty)).toBe(false);

    const resolved = resolvePortalBrand({ aboutBody: 'Hello' }, 'Shop');
    expect(resolved.title).toBe(DEFAULT_PORTAL_TITLE);
    expect(resolved.aboutTitle).toBe(DEFAULT_PORTAL_ABOUT_TITLE);
    expect(resolved.aboutBody).toBe('Hello');
    expect(resolved.hasCustomBrand).toBe(true);
    expect(portalBrandHasCustomAbout(resolved)).toBe(true);
  });

  it('fills missing logo and title on the identity form', () => {
    expect(withPortalBrandDefaults(null)).toEqual({
      logoUrl: DEFAULT_PORTAL_LOGO_URL,
      title: DEFAULT_PORTAL_TITLE,
      aboutTitle: DEFAULT_PORTAL_ABOUT_TITLE,
      aboutBody: DEFAULT_PORTAL_ABOUT_BODY,
    });
    expect(withPortalBrandDefaults({ title: 'Harbor' }).title).toBe('Harbor');
    expect(withPortalBrandDefaults({ title: 'Harbor' }).logoUrl).toBe(DEFAULT_PORTAL_LOGO_URL);
  });

  it('round-trips brand through experience manifest validation', () => {
    const result = validateExperienceManifest({
      id: 'admin',
      cultureId: 'us',
      portals: [
        defaultHomePortal(),
        {
          ...defaultStudioPortal(),
          brand: {
            title: 'Studio',
            aboutTitle: 'About Studio',
            aboutBody: 'Operator workspace',
          },
        },
        defaultComponentAlonePortal(),
      ],
    });
    expect(result.valid).toBe(true);
    if (result.valid) {
      const studio = result.manifest.portals.find((portal) => portal.segment === 'studio');
      expect(studio?.brand?.title).toBe('Studio');
      expect(studio?.brand?.aboutBody).toBe('Operator workspace');
    }
  });

  it('seeds Studio with the built-in identity', () => {
    expect(defaultStudioPortal().brand?.logoUrl).toBe(DEFAULT_PORTAL_LOGO_URL);
    expect(defaultStudioPortal().brand?.title).toBe(DEFAULT_PORTAL_TITLE);
    expect(defaultStudioPortal().brand?.aboutTitle).toBe(DEFAULT_PORTAL_ABOUT_TITLE);
    expect(defaultStudioPortal().brand?.aboutBody).toBe(DEFAULT_PORTAL_ABOUT_BODY);
  });
  describe('assistant identity (#32)', () => {
    it('accepts only portal assistant icon assets', () => {
      expect(isAllowedPortalAssistantIconUrl('/assets/workspace/portals/shop/assistant.svg')).toBe(true);
      expect(isAllowedPortalAssistantIconUrl('/assets/workspace/portals/shop/logo.png')).toBe(false);
      expect(isAllowedPortalAssistantIconUrl('https://evil.example/assistant.png')).toBe(false);
      expect(isAllowedPortalAssistantIconUrl('/assets/workspace/portals/../assistant.png')).toBe(false);
    });

    it('normalizes an empty, enabled assistant to null', () => {
      expect(normalizePortalAssistantBrand({ displayName: '  ', enabled: true })).toBeNull();
      expect(normalizePortalBrand({ assistant: { displayName: '' } })).toBeNull();
    });

    it('keeps name, icon and a disabled flag', () => {
      expect(normalizePortalBrand({
        assistant: {
          displayName: ' Sara ',
          iconUrl: '/assets/workspace/portals/shop/assistant.png?v=2',
        },
      })?.assistant).toEqual({
        displayName: 'Sara',
        iconUrl: '/assets/workspace/portals/shop/assistant.png',
        enabled: true,
      });
      expect(normalizePortalBrand({ assistant: { enabled: false } })?.assistant).toEqual({
        displayName: null,
        iconUrl: null,
        enabled: false,
      });
    });

    it('drops a disallowed icon on normalize and rejects it on parse', () => {
      expect(normalizePortalAssistantBrand({ displayName: 'Sara', iconUrl: '/elsewhere.png' })?.iconUrl).toBeNull();
      expect(parsePortalBrandField({ assistant: { iconUrl: '/elsewhere.png' } }).ok).toBe(false);
      expect(parsePortalBrandField({ assistant: { enabled: 'no' } }).ok).toBe(false);
      expect(parsePortalBrandField({ assistant: { displayName: 'x'.repeat(41) } }).ok).toBe(false);
      expect(parsePortalBrandField({ assistant: 'nope' }).ok).toBe(false);
      expect(parsePortalBrandField({ assistant: { displayName: 'Sara', enabled: false } }).ok).toBe(true);
    });

    it('resolves to enabled with no overrides when the portal set nothing', () => {
      expect(resolvePortalAssistantBrand(null)).toEqual({ enabled: true });
      expect(resolvePortalBrand(null).assistant).toEqual({ enabled: true });
      expect(resolvePortalBrand({ assistant: { displayName: 'Sara', enabled: false } }).assistant).toEqual({
        displayName: 'Sara',
        enabled: false,
      });
    });
  });
});
