import {
  deleteSecretsForOwner,
  getSecret,
  setSecret,
} from '../security/credentialVault/credentialVault';

/** #321 phase 5 — secrets for base_api_connections live in Core Credential Vault, not the connection row. */
export const API_CATALOG_CONNECTION_VAULT_OWNER_TYPE = 'api_catalog_connection';
export const API_CATALOG_CONNECTION_SECRET_PURPOSE = 'secret';
export const API_CATALOG_CONNECTION_OAUTH_TOKENS_PURPOSE = 'oauth_tokens';

export async function setApiCatalogConnectionSecret(connectionId: string, plaintext: string): Promise<void> {
  await setSecret(API_CATALOG_CONNECTION_VAULT_OWNER_TYPE, connectionId, API_CATALOG_CONNECTION_SECRET_PURPOSE, plaintext);
}

export async function getApiCatalogConnectionSecret(connectionId: string): Promise<string | null> {
  return getSecret(API_CATALOG_CONNECTION_VAULT_OWNER_TYPE, connectionId, API_CATALOG_CONNECTION_SECRET_PURPOSE);
}

export async function deleteApiCatalogConnectionSecrets(connectionId: string): Promise<void> {
  await deleteSecretsForOwner(API_CATALOG_CONNECTION_VAULT_OWNER_TYPE, connectionId);
}

export async function setApiCatalogConnectionOAuthTokens(connectionId: string, plaintextJson: string): Promise<void> {
  await setSecret(
    API_CATALOG_CONNECTION_VAULT_OWNER_TYPE,
    connectionId,
    API_CATALOG_CONNECTION_OAUTH_TOKENS_PURPOSE,
    plaintextJson,
  );
}

export async function getApiCatalogConnectionOAuthTokens(connectionId: string): Promise<string | null> {
  return getSecret(
    API_CATALOG_CONNECTION_VAULT_OWNER_TYPE,
    connectionId,
    API_CATALOG_CONNECTION_OAUTH_TOKENS_PURPOSE,
  );
}