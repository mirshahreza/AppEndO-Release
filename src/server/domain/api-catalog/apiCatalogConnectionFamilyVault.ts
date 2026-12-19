import {
  deleteSecretsForOwner,
  getSecret,
  setSecret,
} from '../security/credentialVault/credentialVault';

/** #321 phase 5 — admin-only family secrets (OAuth client_secret); never returned in GET DTOs. */
export const API_CATALOG_CONNECTION_FAMILY_VAULT_OWNER_TYPE = 'api_catalog_connection_family';
export const API_CATALOG_CONNECTION_FAMILY_ADMIN_SECRET_PURPOSE = 'admin_secret';

export async function setApiCatalogConnectionFamilyAdminSecret(familyId: string, plaintext: string): Promise<void> {
  await setSecret(
    API_CATALOG_CONNECTION_FAMILY_VAULT_OWNER_TYPE,
    familyId,
    API_CATALOG_CONNECTION_FAMILY_ADMIN_SECRET_PURPOSE,
    plaintext,
  );
}

export async function getApiCatalogConnectionFamilyAdminSecret(familyId: string): Promise<string | null> {
  return getSecret(
    API_CATALOG_CONNECTION_FAMILY_VAULT_OWNER_TYPE,
    familyId,
    API_CATALOG_CONNECTION_FAMILY_ADMIN_SECRET_PURPOSE,
  );
}

export async function deleteApiCatalogConnectionFamilySecrets(familyId: string): Promise<void> {
  await deleteSecretsForOwner(API_CATALOG_CONNECTION_FAMILY_VAULT_OWNER_TYPE, familyId);
}