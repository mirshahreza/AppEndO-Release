import { beforeEach, describe, expect, it, vi } from 'vitest';

let stored: unknown = null;

vi.mock('../../../domain/settings/platformBlobSectionRepository', () => ({
  getPlatformBlobSection: vi.fn(async () => (stored ? { value: stored } : null)),
  upsertPlatformBlobSection: vi.fn(async (_key: string, value: unknown) => {
    stored = value;
  }),
}));
vi.mock('../appearanceSessionCache', () => ({ invalidateAppearanceSessionCache: vi.fn() }));

const {
  PortalThemeError,
  readPortalThemeView,
  resetPortalTheme,
  savePortalTheme,
  saveStudioDefaultAccent,
} = await import('../portalTheme.service');

const admin = { userId: 1, isAdmin: true };

describe('portalTheme.service (#116 step 5c-2)', () => {
  beforeEach(() => {
    stored = null;
  });

  it('reads the platform default when a portal has no theme', async () => {
    const view = await readPortalThemeView('shop');
    expect(view.theme).toBeNull();
    expect(view.resolvedTokens).toBeNull();
    expect(view.studioDefaultAccentHex).toBeNull();
  });

  it('saves a portal theme and serves its resolved tokens and contrast', async () => {
    const view = await savePortalTheme(admin, 'shop', {
      accentHex: '#107c10',
      tokens: { '--app-shell-bg': '#f7f7f5', '--not-a-catalog-token': 'red' },
    });
    expect(view.theme?.accentHex).toBe('#107C10');
    expect(view.theme?.tokens).toEqual({ '--app-shell-bg': '#f7f7f5' });
    expect(view.resolvedTokens?.['--app-shell-bg']).toBe('#f7f7f5');
    expect(view.contrast.every((pair) => pair.ok)).toBe(true);
  });

  it('refuses a theme whose text falls below 4.5:1, naming the pairs', async () => {
    await expect(savePortalTheme(admin, 'shop', {
      accentHex: '#038387',
      tokens: { '--app-accent-600': '#9fe0e0' },
    })).rejects.toMatchObject({ statusCode: 422 });
    expect(stored).toBeNull();
  });

  it('refuses a Studio portal theme', async () => {
    await expect(savePortalTheme(admin, 'studio', { accentHex: '#038387' })).rejects.toBeInstanceOf(PortalThemeError);
  });

  it('pins a color mode, keeps it when left out, and removes it with personal (#116 step 7b)', async () => {
    const save = (extra: object) => savePortalTheme(admin, 'shop', { accentHex: '#107C10', ...extra });
    expect((await save({ colorMode: 'dark' })).theme?.colorMode).toBe('dark');
    expect((await save({})).theme?.colorMode).toBe('dark');
    expect((await save({ colorMode: 'personal' })).theme).not.toHaveProperty('colorMode');
    await expect(save({ colorMode: 'auto' })).rejects.toMatchObject({ statusCode: 400 });
  });

  it('resets a portal theme back to the default', async () => {
    await savePortalTheme(admin, 'shop', { accentHex: '#107C10' });
    const view = await resetPortalTheme(admin, 'shop');
    expect(view.theme).toBeNull();
  });

  it('keeps the Studio default accent to palette swatches', async () => {
    await expect(saveStudioDefaultAccent(admin, { accentHex: '#123456' })).rejects.toMatchObject({ statusCode: 400 });
    await expect(saveStudioDefaultAccent(admin, { accentHex: '#038387' })).resolves.toBe('#038387');
    expect((await readPortalThemeView('studio')).studioDefaultAccentHex).toBe('#038387');
  });
});
