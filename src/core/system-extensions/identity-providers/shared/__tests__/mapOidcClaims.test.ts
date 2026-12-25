import { describe, expect, it } from 'vitest';
import { mapMicrosoftClaims, mapOidcClaims } from '../mapOidcClaims';

describe('verified email of an external account (#327 L5)', () => {
  it('is not assumed because Microsoft sent an address', () => {
    expect(mapMicrosoftClaims({ oid: '1', email: 'victim@contoso.com' }).emailVerified).toBe(false);
    expect(mapMicrosoftClaims({ oid: '1', email: 'user@contoso.com', xms_edov: '0' }).emailVerified).toBe(false);
    expect(mapMicrosoftClaims({ oid: '1', email: 'user@contoso.com', xms_edov: '1' }).emailVerified).toBe(true);
    expect(mapMicrosoftClaims({ oid: '1', email: 'user@contoso.com', email_verified: true }).emailVerified).toBe(true);
  });

  it('never comes from a user name in the shape of an address', () => {
    expect(mapMicrosoftClaims({ oid: '1', upn: 'victim@contoso.com', email_verified: true, xms_edov: true }).emailVerified).toBe(false);
    expect(mapOidcClaims({ sub: '1', preferred_username: 'victim@contoso.com', email_verified: true }).emailVerified).toBe(false);
  });
});
