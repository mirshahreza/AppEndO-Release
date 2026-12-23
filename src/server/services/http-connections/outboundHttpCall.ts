import http from "node:http";
import https from "node:https";
import { createSsrfGuardedFetch } from "../ai/mcp/mcpUrlGuard";

export type OutboundHttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" | "OPTIONS";

export type OutboundHttpResult = {
  status: number;
  headers: Record<string, string>;
  body: unknown;
  durationMs: number;
  truncated: boolean;
};

const CALL_TIMEOUT_MS = 15000;
const MAX_RESPONSE_BYTES = 200_000;

const ssrfGuardedFetch = createSsrfGuardedFetch();

function parseHttpResponseText(rawText: string): { body: unknown; truncated: boolean } {
  const truncated = rawText.length > MAX_RESPONSE_BYTES;
  const text = truncated ? rawText.slice(0, MAX_RESPONSE_BYTES) : rawText;
  let parsedBody: unknown = text;
  try {
    parsedBody = text ? JSON.parse(text) : null;
  } catch {
    // Non-JSON response - return as plain text.
  }
  return { body: parsedBody, truncated };
}

/**
 * Node fetch rejects GET/HEAD with a body; legacy APIs (and Postman) still send GET + JSON body.
 */
function executeNodeHttpCall(
  method: OutboundHttpMethod,
  url: URL,
  headers: Record<string, string>,
  body: string,
  signal: AbortSignal,
): Promise<{ status: number; headers: Record<string, string>; rawText: string }> {
  return new Promise((resolve, reject) => {
    const isHttps = url.protocol === "https:";
    const transport = isHttps ? https : http;
    const requestHeaders = { ...headers };
    if (!Object.keys(requestHeaders).some((key) => key.toLowerCase() === "content-length")) {
      requestHeaders["Content-Length"] = String(Buffer.byteLength(body));
    }

    const port = url.port ? Number(url.port) : isHttps ? 443 : 80;
    const req = transport.request(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port,
        path: `${url.pathname}${url.search}`,
        method,
        headers: requestHeaders,
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400) {
          res.resume();
          reject(new Error("MCP HTTP redirect is not allowed."));
          return;
        }
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          const responseHeaders: Record<string, string> = {};
          for (const [key, value] of Object.entries(res.headers)) {
            if (value === undefined) {
              continue;
            }
            responseHeaders[key] = Array.isArray(value) ? value.join(", ") : value;
          }
          resolve({
            status,
            headers: responseHeaders,
            rawText: Buffer.concat(chunks).toString("utf8"),
          });
        });
        res.on("error", reject);
      },
    );

    const onAbort = () => {
      req.destroy(new DOMException("The operation was aborted.", "AbortError"));
    };
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener("abort", onAbort, { once: true });
    req.on("error", (err) => {
      signal.removeEventListener("abort", onAbort);
      reject(err);
    });
    req.on("close", () => signal.removeEventListener("abort", onAbort));

    req.write(body);
    req.end();
  });
}

/**
 * One outbound call with the time and size limits every caller shares. The caller checks the address first
 * (`validateMcpRemoteUrl`) and builds the headers and the body.
 */
export async function executeHttpCall(
  method: OutboundHttpMethod,
  url: URL,
  headers: Record<string, string>,
  body: string | undefined,
): Promise<OutboundHttpResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), CALL_TIMEOUT_MS);
  const startedAt = Date.now();
  try {
    if (method === "GET" && body !== undefined) {
      const nodeResult = await executeNodeHttpCall(method, url, headers, body, controller.signal);
      const durationMs = Date.now() - startedAt;
      const { body: parsedBody, truncated } = parseHttpResponseText(nodeResult.rawText);
      return {
        status: nodeResult.status,
        headers: nodeResult.headers,
        body: parsedBody,
        durationMs,
        truncated,
      };
    }

    const response = await ssrfGuardedFetch(url, {
      method,
      headers,
      body,
      signal: controller.signal,
    });
    const durationMs = Date.now() - startedAt;

    const rawText = await response.text();
    const { body: parsedBody, truncated } = parseHttpResponseText(rawText);

    const responseHeaders: Record<string, string> = {};
    response.headers.forEach((value, key) => {
      responseHeaders[key] = value;
    });

    return { status: response.status, headers: responseHeaders, body: parsedBody, durationMs, truncated };
  } finally {
    clearTimeout(timeout);
  }
}
