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

type GraphqlAdapterInput = {
  connector: WorkspaceDataConnector;
  query?: string;
  variables?: Record<string, unknown>;
  responseMapping?: DesignerResponseMapping;
  op?: 'list' | 'detail';
  primaryKey?: string;
  id?: string;
  fetchImpl?: typeof fetch;
  validateUrl?: typeof validateMcpRemoteUrl;
};

const buildAuthHeaders = (connector: WorkspaceDataConnector): Record<string, string> => {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    ...(connector.headers ?? {}),
  };
  const auth = connector.auth;
  if (auth?.kind === 'bearer' && auth.token.trim()) {
    headers.Authorization = `Bearer ${auth.token.trim()}`;
  } else if (auth?.kind === 'api-key-header' && auth.token.trim()) {
    headers[auth.headerName] = auth.token.trim();
  }
  return headers;
};

export const runGraphqlAdapter = async (
  input: GraphqlAdapterInput,
): Promise<DesignerConnectorQueryResult> => {
  const baseUrl = input.connector.baseUrl?.trim();
  if (!baseUrl) {
    throw new HttpError(400, 'graphql connector requires baseUrl.');
  }

  const query = (input.query ?? input.connector.graphqlQuery ?? '').trim();
  if (!query) {
    throw new HttpError(400, 'GraphQL query is required on the connector or request.');
  }

  const targetUrl = joinConnectorUrl(baseUrl, input.connector.graphqlPath?.trim() || '/graphql').toString();
  const validateUrl = input.validateUrl ?? validateMcpRemoteUrl;
  const fetchImpl = input.fetchImpl ?? guardedFetch;

  let validated: URL;
  try {
    validated = await validateUrl(targetUrl);
  } catch (error) {
    throw new HttpError(400, error instanceof Error ? error.message : 'URL failed SSRF validation.');
  }

  const response = await fetchImpl(validated, {
    method: 'POST',
    headers: buildAuthHeaders(input.connector),
    body: JSON.stringify({
      query,
      variables: input.variables ?? {},
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new HttpError(502, `GraphQL request failed (${response.status}).`);
  }

  const { text, truncated } = await readTextCapped(response, MAX_RESPONSE_BYTES);
  if (truncated) {
    throw new HttpError(502, 'GraphQL response exceeds size limit.');
  }
  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch {
    throw new HttpError(502, 'GraphQL response is not valid JSON.');
  }
  if (
    payload
    && typeof payload === 'object'
    && Array.isArray((payload as { errors?: unknown }).errors)
    && ((payload as { errors: unknown[] }).errors.length > 0)
  ) {
    const first = (payload as { errors: Array<{ message?: string }> }).errors[0];
    throw new HttpError(502, first?.message?.trim() || 'GraphQL response contained errors.');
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
