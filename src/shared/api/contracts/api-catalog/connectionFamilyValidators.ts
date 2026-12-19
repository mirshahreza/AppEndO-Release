import { z } from 'zod';
import { API_CATALOG_CONNECTION_FAMILY_AUTH_KINDS } from './types';

const httpsUrl = z.string().url().refine((value) => value.startsWith('https://'), {
  message: 'Must be an https URL.',
});

export const oauth2FamilyConfigSchema = z.object({
  clientId: z.string().min(1).max(256),
  authorizationUrl: httpsUrl,
  tokenUrl: httpsUrl,
  scopes: z.array(z.string().min(1).max(200)).max(50),
  usePkce: z.boolean(),
}).strict();

export const apiKeyFamilyConfigSchema = z.object({
  headerName: z.string().min(1).max(120),
}).strict();

export const createConnectionFamilyBodySchema = z.discriminatedUnion('authKind', [
  z.object({
    catalogId: z.string().min(1).max(64),
    slug: z.string().min(1).max(64).regex(/^[a-z0-9][a-z0-9-]*$/),
    titleKey: z.string().min(1).max(200),
    authKind: z.literal('oauth2_auth_code'),
    baseUrl: httpsUrl,
    enabled: z.boolean().optional(),
    config: oauth2FamilyConfigSchema,
    adminSecret: z.string().min(1).max(4000).optional(),
  }).strict(),
  z.object({
    catalogId: z.string().min(1).max(64),
    slug: z.string().min(1).max(64).regex(/^[a-z0-9][a-z0-9-]*$/),
    titleKey: z.string().min(1).max(200),
    authKind: z.literal('api_key'),
    baseUrl: httpsUrl,
    enabled: z.boolean().optional(),
    config: apiKeyFamilyConfigSchema,
  }).strict(),
]);

export const updateConnectionFamilyBodySchema = z.object({
  titleKey: z.string().min(1).max(200).optional(),
  baseUrl: httpsUrl.optional(),
  enabled: z.boolean().optional(),
  config: z.union([oauth2FamilyConfigSchema, apiKeyFamilyConfigSchema]).optional(),
}).strict();

export const connectionFamilyAdminSecretBodySchema = z.object({
  secret: z.string().min(1).max(4000),
}).strict();

export const isConnectionFamilyAuthKind = (
  value: unknown,
): value is typeof API_CATALOG_CONNECTION_FAMILY_AUTH_KINDS[number] => (
  typeof value === 'string' && (API_CATALOG_CONNECTION_FAMILY_AUTH_KINDS as readonly string[]).includes(value)
);