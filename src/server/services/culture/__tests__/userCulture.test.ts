import { beforeEach, describe, expect, it, vi } from 'vitest';

const store = vi.hoisted(() => ({ value: new Map<number, string>(), upsert: vi.fn() }));
vi.mock('../../../domain/attributes/settingsAttributesRepository', () => ({ ensureBuiltinUserJsonAttribute: async () => 5 }));
vi.mock('../../../domain/attributes/valueRepository', () => ({
  listUserAttributeRows: async (userId: number) => (store.value.has(userId) ? [{ key: 'last_culture', value_text: store.value.get(userId) }] : []),
  upsertUserAttributeValue: store.upsert,
}));
vi.mock('../../../../core/culture/CultureRegistry', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../core/culture/CultureRegistry')>()),
  getEnabledCulturePackIds: () => ['us', 'ir', 'iq'],
}));

import { agentNotice, workReasonText } from '../../ai/agentNotices';
import { cultureIdOfReferer, rememberUserCulture, resetRememberedCulturesForTests, userCultureContext } from '../userCulture.service';

beforeEach(() => {
  resetRememberedCulturesForTests();
  store.value.clear();
  store.upsert.mockReset().mockImplementation(async (_definition: number, userId: number, text: string) => { store.value.set(userId, text); });
});

describe('#203 the language a user is written to in', () => {
  it('is the one they last used, each user their own', async () => {
    await rememberUserCulture(7, 'ir');
    await rememberUserCulture(8, 'iq');
    const [fa, ar, en] = await Promise.all([7, 8, 9].map((userId) => agentNotice(userId, 'failed', { title: 'X' })));
    expect(new Set([fa, ar, en]).size).toBe(3);
    expect(fa).toMatch(/[\u0600-\u06FF]/);
    expect(await workReasonText(9, 'timeout')).toContain('It took too long');
    expect(await workReasonText(7, 'timeout')).toMatch(/[\u0600-\u06FF]/);
    expect(await userCultureContext(7, { timeZone: 'Europe/Berlin' })).toMatchObject({ language: 'fa', calendar: 'jalali', timeZone: 'Europe/Berlin' });
  });

  it('is written once, not on every request, and never from a culture that is not enabled', async () => {
    await rememberUserCulture(7, 'ir');
    await rememberUserCulture(7, 'ir');
    await rememberUserCulture(7, 'us');
    await rememberUserCulture(8, 'xx');
    await rememberUserCulture(8, undefined);
    expect(store.upsert).toHaveBeenCalledTimes(1);
  });

  it('does not break the request when it cannot be kept, and is tried again', async () => {
    store.upsert.mockRejectedValueOnce(new Error('db down'));
    await expect(rememberUserCulture(7, 'ir')).resolves.toBeUndefined();
    await rememberUserCulture(7, 'ir');
    expect(store.value.get(7)).toBe('"ir"');
  });

  it('is read from the address of the page', () => {
    expect(cultureIdOfReferer('https://app.example.test/ir/shop/orders')).toBe('ir');
    for (const address of ['https://app.example.test/studio/x', 'https://app.example.test/', 'nonsense', undefined]) expect(cultureIdOfReferer(address)).toBeUndefined();
  });
});
