const MICROSOFT_LOGIN_HOSTS = /^login\.(microsoftonline\.(com|us)|partner\.microsoftonline\.cn|windows\.net)$/i;
const SHARED_TENANTS = new Set(['common', 'organizations', 'consumers']);

export const SHARED_TENANT_MESSAGE =
  'This issuer accepts accounts of every Microsoft tenant. Use the issuer of your own tenant: https://login.microsoftonline.com/<tenant id>/v2.0';

/** #327 L5 — with a shared Microsoft issuer anyone who creates a tenant is a valid user, so it is refused. */
export const isSharedTenantIssuer = (issuerUrl: string | undefined): boolean => {
  const value = issuerUrl?.trim() ?? '';
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  const tenant = url.pathname.split('/').filter(Boolean)[0]?.toLowerCase() ?? '';
  return MICROSOFT_LOGIN_HOSTS.test(url.hostname) && SHARED_TENANTS.has(tenant);
};
