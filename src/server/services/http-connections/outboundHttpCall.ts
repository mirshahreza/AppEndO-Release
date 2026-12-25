import http from "node:http";
import https from "node:https";
import { outboundNetwork, readTextCapped, type OutboundNetwork } from "../../http/safeFetch";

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

function parseHttpResponseText(text: string): unknown {
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return text; // not JSON
  }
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
  network: OutboundNetwork,
): Promise<{ status: number; headers: Record<string, string>; text: string; truncated: boolean }> {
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
        hostname: url.hostname.replace(/^\[|\]$/g, ""),
        port,
        path: `${url.pathname}${url.search}`,
        method,
        headers: requestHeaders,
        lookup: network.lookup,
        agent: false, // a shared agent could reuse a connection that the lookup never checked
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400) {
          res.resume();
          reject(new Error("HTTP redirect is not allowed."));
          return;
        }
        const chunks: Buffer[] = [];
        let left = MAX_RESPONSE_BYTES;
        const finish = (truncated: boolean) => {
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
            text: new TextDecoder().decode(Buffer.concat(chunks), { stream: truncated }),
            truncated,
          });
        };
        res.on("data", (chunk: Buffer) => {
          if (left < 0) return;
          chunks.push(chunk.subarray(0, left));
          left -= chunk.length;
          if (left < 0) {
            finish(true);
            res.destroy();
          }
        });
        res.on("end", () => finish(false));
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
 * One outbound call with the time and size limits every caller shares. The connection itself refuses a
 * blocked address. The caller builds the headers and the body. Tests may pass their own network.
 */
export async function executeHttpCall(
  method: OutboundHttpMethod,
  url: URL,
  headers: Record<string, string>,
  body: string | undefined,
  network: OutboundNetwork = outboundNetwork,
): Promise<OutboundHttpResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), CALL_TIMEOUT_MS);
  const startedAt = Date.now();
  try {
    if (method === "GET" && body !== undefined) {
      // An address literal never reaches the lookup.
      const checkedUrl = network.assertUrl(url.toString());
      const nodeResult = await executeNodeHttpCall(method, checkedUrl, headers, body, controller.signal, network);
      const durationMs = Date.now() - startedAt;
      return {
        status: nodeResult.status,
        headers: nodeResult.headers,
        body: parseHttpResponseText(nodeResult.text),
        durationMs,
        truncated: nodeResult.truncated,
      };
    }

    const response = await network.fetch(url, {
      method,
      headers,
      body,
      signal: controller.signal,
    });
    const durationMs = Date.now() - startedAt;

    const { text, truncated } = await readTextCapped(response, MAX_RESPONSE_BYTES);

    const responseHeaders: Record<string, string> = {};
    response.headers.forEach((value, key) => {
      responseHeaders[key] = value;
    });

    return { status: response.status, headers: responseHeaders, body: parseHttpResponseText(text), durationMs, truncated };
  } finally {
    clearTimeout(timeout);
  }
}
