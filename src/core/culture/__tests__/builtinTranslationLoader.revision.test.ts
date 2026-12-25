import { beforeEach, describe, expect, it, vi } from 'vitest';

const reply = (revision: number, packagesTag = '', value = `r${revision}`) => ({
  ok: true,
  json: async () => ({
    success: true, bundleId: 'ir', revision, packagesTag, bundle: { 'test.key': value },
  }),
});

describe('translation bundle requested before boot', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.unstubAllGlobals();
  });

  const setup = async (fetchMock: ReturnType<typeof vi.fn>) => {
    vi.stubGlobal('fetch', fetchMock);
    const overrides = await import('../CultureTranslationOverrides');
    const loader = await import('../builtinTranslationLoader');
    return { boot: overrides.bootstrapCultureTranslationRuntime, load: loader.loadBuiltinTranslationBundle };
  };

  it('is kept when boot names the revision it was built from', async () => {
    const fetchMock = vi.fn(async () => reply(4, 'abc'));
    const { boot, load } = await setup(fetchMock);
    await load('ir');
    boot({ revision: 4, cultureOverrides: {}, packagesTag: 'abc' });
    expect((await load('ir'))['test.key']).toBe('r4');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('is shared while it is still on its way', async () => {
    let send!: (value: unknown) => void;
    const fetchMock = vi.fn(() => new Promise((resolve) => { send = resolve; }));
    const { boot, load } = await setup(fetchMock);
    const early = load('ir');
    boot({ revision: 4, cultureOverrides: {} });
    const late = load('ir');
    send(reply(4));
    expect((await early)['test.key']).toBe('r4');
    expect((await late)['test.key']).toBe('r4');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('is replaced when the revision or the package translations moved on', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(reply(3))
      .mockResolvedValueOnce(reply(4))
      .mockResolvedValueOnce(reply(4, 'new', 'packages'));
    const { boot, load } = await setup(fetchMock);
    await load('ir');
    boot({ revision: 4, cultureOverrides: {} });
    expect((await load('ir'))['test.key']).toBe('r4');
    boot({ revision: 4, cultureOverrides: {}, packagesTag: 'new' });
    expect((await load('ir'))['test.key']).toBe('packages');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('comes from the page head when that one is current, and is fetched again when it is not', async () => {
    const fetchMock = vi.fn(async () => reply(5));
    const path = '/api/platform/culture-translations/bundle/ir';
    const { boot, load } = await setup(fetchMock);
    try {
      vi.stubGlobal('window', { __appendoFirstRequests: { [path]: Promise.resolve(reply(4)) }, dispatchEvent: () => true });
      boot({ revision: 4, cultureOverrides: {} });
      expect((await load('ir'))['test.key']).toBe('r4');
      expect(fetchMock).not.toHaveBeenCalled();

      vi.stubGlobal('window', { __appendoFirstRequests: { [path]: Promise.resolve(reply(4)) }, dispatchEvent: () => true });
      boot({ revision: 5, cultureOverrides: {} });
      expect((await load('ir'))['test.key']).toBe('r5');
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
