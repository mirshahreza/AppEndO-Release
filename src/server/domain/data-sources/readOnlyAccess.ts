/**
 * #31 decision 15 — the separate read-only login a data source keeps for the assistant
 * (`query_readonly`). Stored encrypted with the data source (settings.json cipher for the default
 * source, credential vault for the others); the password never leaves the server.
 */

export type DataSourceReadOnlyAccess = {
  username: string;
  password: string;
  /** Schemas the assistant may read; at least one. */
  allowedSchemas: string[];
};

/** What the API returns about the read-only login: never the password. */
export type DataSourceReadOnlyAccessView = {
  configured: boolean;
  username: string;
  allowedSchemas: string[];
  hasPassword: boolean;
};

export const READ_ONLY_ACCESS_MAX_SCHEMAS = 50;

const SCHEMA_NAME_PATTERN = /^[^\s;'"`[\]]{1,128}$/;

export const normalizeAllowedSchemas = (input: unknown): string[] => {
  const raw = Array.isArray(input)
    ? input
    : typeof input === 'string'
      ? input.split(/[,\n]/)
      : [];
  const seen = new Set<string>();
  const schemas: string[] = [];
  for (const item of raw) {
    const schema = String(item ?? '').trim();
    if (!schema) continue;
    const key = schema.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    schemas.push(schema);
  }
  return schemas;
};

export const validateAllowedSchemas = (schemas: string[]): string | null => {
  if (schemas.length === 0) return 'Add at least one allowed schema.';
  if (schemas.length > READ_ONLY_ACCESS_MAX_SCHEMAS) {
    return `At most ${READ_ONLY_ACCESS_MAX_SCHEMAS} allowed schemas.`;
  }
  const invalid = schemas.find((schema) => !SCHEMA_NAME_PATTERN.test(schema));
  return invalid ? `"${invalid}" is not a valid schema name.` : null;
};

/** Parses the decrypted secret; anything unusable reads as "not configured". */
export const parseReadOnlyAccessSecret = (secret: string | null | undefined): DataSourceReadOnlyAccess | undefined => {
  if (!secret) return undefined;
  try {
    const parsed = JSON.parse(secret) as Record<string, unknown>;
    const username = String(parsed.username ?? '').trim();
    const password = String(parsed.password ?? '');
    const allowedSchemas = normalizeAllowedSchemas(parsed.allowedSchemas);
    if (!username || allowedSchemas.length === 0) return undefined;
    return { username, password, allowedSchemas };
  } catch {
    return undefined;
  }
};

export const serializeReadOnlyAccessSecret = (access: DataSourceReadOnlyAccess): string => JSON.stringify({
  username: access.username,
  password: access.password,
  allowedSchemas: access.allowedSchemas,
});

export const toReadOnlyAccessView = (access: DataSourceReadOnlyAccess | undefined): DataSourceReadOnlyAccessView => ({
  configured: Boolean(access),
  username: access?.username ?? '',
  allowedSchemas: access?.allowedSchemas ?? [],
  hasPassword: Boolean(access?.password),
});
