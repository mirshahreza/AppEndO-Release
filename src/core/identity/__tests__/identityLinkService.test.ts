import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../server/domain/users/userRepository', () => ({
  findAuthUserByEmail: vi.fn(),
  findAuthUserRecordById: vi.fn(),
}));
vi.mock('../../../server/domain/auth/userIdentityRepository', () => ({
  createUserIdentity: vi.fn(),
  findUserIdentityRowByProviderSubject: vi.fn(async () => undefined),
  listUserIdentitiesForUser: vi.fn(),
  touchUserIdentityLogin: vi.fn(),
}));
vi.mock('../AccountProvisioner', () => ({ provisionOAuthUser: vi.fn() }));

import { createUserIdentity } from '../../../server/domain/auth/userIdentityRepository';
import { findAuthUserByEmail } from '../../../server/domain/users/userRepository';
import { resolveOAuthUserLink } from '../IdentityLinkService';

const provider = { id: 'google-dev', kind: 'google-oauth', label: 'Google', enabled: true, autoProvision: true } as const;

const link = (emailVerified: boolean, localVerifiedAt: Date | null) => {
  vi.mocked(findAuthUserByEmail).mockResolvedValue({ id: 5, email: 'user@example.com', email_verified_at: localVerifiedAt } as never);
  return resolveOAuthUserLink({ provider, claims: { subject: 's', email: 'user@example.com', emailVerified } as never });
};

describe('linking an external account by email (#327 L5)', () => {
  beforeEach(() => vi.mocked(createUserIdentity).mockClear());

  it('needs the address proven on both sides', async () => {
    expect(await link(true, null)).toEqual({ kind: 'denied', code: 'oauth_link_denied' });
    expect(await link(false, new Date())).toEqual({ kind: 'denied', code: 'oauth_link_denied' });
    expect(createUserIdentity).not.toHaveBeenCalled();
    expect(await link(true, new Date())).toEqual({ kind: 'login', userId: 5 });
  });
});
