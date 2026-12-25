import type { NormalizedIdentityClaims } from '../../../../shared/api/contracts/systemExtensions/types';

const isEmail = (value: unknown): value is string => typeof value === 'string' && value.includes('@');

/** A user name is often shaped like an address, but the provider does not promise that anyone reads mail there. */
const pickEmail = (raw: Record<string, unknown>): string | undefined => {
  if (isEmail(raw.email)) {
    return raw.email.trim().toLowerCase();
  }
  if (isEmail(raw.preferred_username)) {
    return raw.preferred_username.trim().toLowerCase();
  }
  if (isEmail(raw.upn)) {
    return raw.upn.trim().toLowerCase();
  }
  return undefined;
};

export const mapOidcClaims = (raw: Record<string, unknown>): NormalizedIdentityClaims => {
  const subject = String(raw.sub ?? '').trim();
  if (!subject) {
    throw new Error('OIDC profile is missing subject.');
  }

  return {
    subject,
    email: pickEmail(raw),
    emailVerified: isEmail(raw.email) && raw.email_verified === true,
    givenName: typeof raw.given_name === 'string' ? raw.given_name : undefined,
    familyName: typeof raw.family_name === 'string' ? raw.family_name : undefined,
    displayName: typeof raw.name === 'string' ? raw.name : undefined,
    rawClaims: raw,
  };
};

/** Optional Entra claim: the owner of the email's domain is verified. It comes as a boolean, 1 or "1". */
const isDomainOwnerVerified = (value: unknown): boolean => value === true || value === 1 || value === '1' || value === 'true';

/**
 * #327 L5 — in Entra anyone who runs a tenant can type any address into `email`, so the claim alone proves
 * nothing (the "nOAuth" takeover).
 */
export const mapMicrosoftClaims = (raw: Record<string, unknown>): NormalizedIdentityClaims => {
  const subject = String(raw.oid ?? raw.sub ?? '').trim();
  if (!subject) {
    throw new Error('Microsoft profile is missing subject.');
  }

  return {
    subject,
    email: pickEmail(raw),
    emailVerified: isEmail(raw.email) && (raw.email_verified === true || isDomainOwnerVerified(raw.xms_edov)),
    givenName: typeof raw.given_name === 'string' ? raw.given_name : undefined,
    familyName: typeof raw.family_name === 'string' ? raw.family_name : undefined,
    displayName: typeof raw.name === 'string' ? raw.name : undefined,
    rawClaims: raw,
  };
};
