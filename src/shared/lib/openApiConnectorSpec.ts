/**
 * Minimal OpenAPI 3.x reader for PDK-8's HTTP Connections engine — deliberately shallow (no $ref
 * resolution, no schema validation). It exists only to answer "what operations does this API
 * expose" for a picker + "what's its default base URL", not to fully model the spec.
 */

const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;
type HttpMethod = typeof HTTP_METHODS[number];

export type OpenApiConnectorOperation = {
  operationId: string;
  method: Uppercase<HttpMethod>;
  path: string;
  summary?: string;
};

export type ParsedOpenApiConnectorSpec = {
  title?: string;
  baseUrl?: string;
  operations: OpenApiConnectorOperation[];
};

const isPlainObject = (value: unknown): value is Record<string, unknown> => (
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)
);

export function parseOpenApiConnectorSpec(raw: string): ParsedOpenApiConnectorSpec {
  let spec: unknown;
  try {
    spec = JSON.parse(raw);
  } catch {
    throw new Error('OpenAPI spec must be valid JSON.');
  }

  if (!isPlainObject(spec)) {
    throw new Error('OpenAPI spec must be a JSON object.');
  }

  const info = isPlainObject(spec.info) ? spec.info : {};
  const title = typeof info.title === 'string' ? info.title : undefined;

  const servers = Array.isArray(spec.servers) ? spec.servers : [];
  const firstServer = servers.find((server): server is Record<string, unknown> => isPlainObject(server) && typeof server.url === 'string');
  const baseUrl = firstServer ? String(firstServer.url) : undefined;

  const paths = isPlainObject(spec.paths) ? spec.paths : {};
  const operations: OpenApiConnectorOperation[] = [];

  for (const [pathKey, pathItemRaw] of Object.entries(paths)) {
    if (!isPlainObject(pathItemRaw)) {
      continue;
    }
    for (const method of HTTP_METHODS) {
      const operationRaw = pathItemRaw[method];
      if (!isPlainObject(operationRaw)) {
        continue;
      }
      const rawOperationId = typeof operationRaw.operationId === 'string' && operationRaw.operationId.trim()
        ? operationRaw.operationId.trim()
        : `${method}_${pathKey}`;
      const summary = typeof operationRaw.summary === 'string' ? operationRaw.summary : undefined;
      operations.push({
        operationId: rawOperationId,
        method: method.toUpperCase() as Uppercase<HttpMethod>,
        path: pathKey,
        summary,
      });
    }
  }

  if (operations.length === 0) {
    throw new Error('OpenAPI spec has no operations under "paths".');
  }

  return { title, baseUrl, operations };
}

/** Substitutes `{param}` placeholders in an operation's path template with provided values. Unresolved placeholders are left as-is so the caller sees a clear 404 rather than a silent wrong URL. */
export function fillOpenApiPathParams(pathTemplate: string, pathParams: Record<string, string> | undefined): string {
  if (!pathParams) {
    return pathTemplate;
  }
  return pathTemplate.replace(/\{([^}]+)\}/g, (match, key: string) => (
    Object.prototype.hasOwnProperty.call(pathParams, key) ? encodeURIComponent(pathParams[key]) : match
  ));
}
