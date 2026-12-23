import { validateMcpRemoteUrl } from '../ai/mcp/mcpUrlGuard';
import { executeHttpCall } from '../http-connections/outboundHttpCall';
import type { OperationHttpMethod } from '../../../shared/api/contracts/api-catalog/types';

/** #321 phase 5 — outbound HTTP via the shared outbound call. */
export const postCatalogFormUrlEncoded = async (
  absoluteUrl: string,
  body: URLSearchParams,
): Promise<{ status: number; body: unknown; durationMs: number }> => {
  const url = await validateMcpRemoteUrl(absoluteUrl);
  const result = await executeHttpCall('POST', url, {
    Accept: 'application/json',
    'Content-Type': 'application/x-www-form-urlencoded',
  }, body.toString());
  return { status: result.status, body: result.body, durationMs: result.durationMs };
};

export const catalogOutboundJsonRequest = async (
  method: OperationHttpMethod,
  url: URL,
  headers: Record<string, string>,
  jsonBody: string | undefined,
) => executeHttpCall(method, url, headers, jsonBody);
