import { describe, expect, it } from 'vitest';
import {
  applyOverridesToPack,
  assertSettingsTextIsNotLegacy,
  diffCultureBundles,
  diffSettingsFlags,
  listKeptOverrides,
} from '../cultureSettingsDiff';

describe('culture and settings diff', () => {
  it('lists missing and different repo keys without treating overrides as drift', () => {
    const drift = diffCultureBundles(
      { us: { hello: 'Hello', extra: 'New' }, iq: { hello: 'مرحبا' } },
      { us: { hello: 'Hi' } },
    );
    expect(drift).toEqual([
      { bundleId: 'iq', key: 'hello', kind: 'missing' },
      { bundleId: 'us', key: 'extra', kind: 'missing' },
      { bundleId: 'us', key: 'hello', kind: 'different' },
    ]);
  });

  it('writes an admin override into the culture pack', () => {
    expect(applyOverridesToPack({ hello: 'Hello' }, { hello: 'custom', extra: 'x' })).toEqual({
      hello: 'custom',
      extra: 'x',
    });
  });

  it('reports every non-secret product default that differs', () => {
    const defaults = {
      platformFeedback: { policy: { enabled: false, allowAnonymous: false } },
      platformRouteLoading: { showSplash: true },
      cache: { ttlSeconds: 30 },
      security: { accessTokenSecret: 'seed' },
    };
    const stored = {
      platformFeedback: { policy: { enabled: true, allowAnonymous: false } },
      platformRouteLoading: { showSplash: false },
      cache: { ttlSeconds: 30 },
      security: { accessTokenSecret: 'live' },
    };
    expect(diffSettingsFlags(defaults, stored)).toEqual([
      'platformFeedback.policy.enabled',
      'platformRouteLoading.showSplash',
    ]);
  });

  it('keeps admin overrides as their own list', () => {
    expect(listKeptOverrides({ iq: { hello: 'custom' }, us: {} })).toEqual([
      { cultureId: 'iq', key: 'hello' },
    ]);
  });

  it('reports settings flag paths and skips secret keys', () => {
    expect(diffSettingsFlags(
      { enabled: false, accessTokenSecret: 'seed', nested: { allowAnonymous: false } },
      { enabled: true, accessTokenSecret: 'live', nested: { allowAnonymous: false } },
    )).toEqual(['enabled']);
  });

  it('refuses a settings file that names the legacy database', () => {
    expect(() => assertSettingsTextIsNotLegacy('server=185.4.115.227;database=MembersV2'))
      .toThrow(/legacy MembersV2/);
  });
});
