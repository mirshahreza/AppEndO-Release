import type { DesignerConnectorQueryResult } from '../../../../domain/component-designer/dataConnectorTypes';
import {
  mapConnectorPayloadToQueryResult,
  selectConnectorDetailRecord,
} from '../../../../domain/component-designer/dataConnectorMapping';
import type { DesignerResponseMapping } from '../../../../domain/component-designer/types';
import {
  createSsrfGuardedFetch,
  validateMcpRemoteUrl,
} from '../../../services/ai/mcp/mcpUrlGuard';
import type { WorkspaceDataConnector } from '../../../../domain/component-designer/dataConnectorTypes';
import { HttpError } from '../../../errors/HttpError';
import { readTextCapped } from '../../../http/safeFetch';
import { joinConnectorUrl } from './connectorUrl';

const guardedFetch = createSsrfGuardedFetch();
const MAX_RESPONSE_BYTES = 2_000_000;
const REQUEST_TIMEOUT_MS = 30_000;

type RestExternalAdapterInput = {
  connector: WorkspaceDataConnector;
  path?: string;
  method?: string;
  query?: Record<string, string>;
  responseMapping?: DesignerResponseMapping;
  op?: 'list' | 'detail';
  primaryKey?: string;
  id?: string;
  /** Injectable for unit tests. */
  fetchImpl?: typeof fetch;
  validateUrl?: typeof validateMcpRemoteUrl;
};

const buildAuthHeaders = (connector: WorkspaceDataConnector): Record<string, string> => {
  const headers: Record<string, string> = { ...(connector.headers ?? {}) };
  const auth = connector.auth;
  if (auth?.kind === 'bearer' && auth.token.trim()) {
    headers.Authorization = `Bearer ${auth.token.trim()}`;
  } else if (auth?.kind === 'api-key-header' && auth.token.trim()) {
    headers[auth.headerName] = auth.token.trim();
  }
  return headers;
};

export const runRestExternalAdapter = async (
  input: RestExternalAdapterInput,
): Promise<DesignerConnectorQueryResult> => {
  const baseUrl = input.connector.baseUrl?.trim();
  if (!baseUrl) {
    throw new HttpError(400, 'rest-external connector requires baseUrl.');
  }

  const pathSuffix = input.path?.trim() || input.connector.defaultPath?.trim() || '';
  const url = joinConnectorUrl(baseUrl, pathSuffix);
  if (input.query) {
    for (const [key, value] of Object.entries(input.query)) {
      if (key.trim() && value !== undefined && value !== null) {
        url.searchParams.set(key, String(value));
      }
    }
  }

  const validateUrl = input.validateUrl ?? validateMcpRemoteUrl;
  const fetchImpl = input.fetchImpl ?? guardedFetch;
  let validated: URL;
  try {
    validated = await validateUrl(url.toString());
  } catch (error) {
    throw new HttpError(400, error instanceof Error ? error.message : 'URL failed SSRF validation.');
  }

  const method = (input.method ?? 'GET').toUpperCase();
  const response = await fetchImpl(validated, {
    method,
    headers: buildAuthHeaders(input.connector),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new HttpError(502, `External API request failed (${response.status}).`);
  }

  const { text, truncated } = await readTextCapped(response, MAX_RESPONSE_BYTES);
  if (truncated) {
    throw new HttpError(502, 'External API response exceeds size limit.');
  }
  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch {
    throw new HttpError(502, 'External API response is not valid JSON.');
  }
  const mapping = input.responseMapping ?? input.connector.responseMapping;
  const mapped = mapConnectorPayloadToQueryResult(payload, mapping);

  if (input.op === 'detail') {
    return selectConnectorDetailRecord(mapped, {
      primaryKey: input.primaryKey,
      id: input.id,
    });
  }

  return mapped;
};
