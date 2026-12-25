import { Agent, fetch as undiciFetch } from 'undici';
import {
  createOutboundAddressPolicy,
  OutboundBlockedError,
  type OutboundAddressPolicy,
} from './outboundAddress';

/**
 * The one way out for requests whose address a user, a package or a remote service can choose.
 * The host name is resolved and checked inside the connection itself, so the address that was
 * checked is the address that is used. Undici's own fetch goes with undici's Agent: the global
 * fetch of Node is another undici version.
 */

export type SafeFetchLimits = { timeoutMs: number; maxBytes: number };

export type OutboundNetwork = OutboundAddressPolicy & {
  /** Like `fetch`, for checked addresses only. Refuses a redirect. No time or size limit of its own. */
  fetch: typeof fetch;
  /** `fetch` with a time limit that covers the body, and a body that stops with an error at the limit. */
  safeFetch: (url: string | URL, init: RequestInit | undefined, limits: SafeFetchLimits) => Promise<Response>;
};

const NULL_BODY_STATUSES = new Set([204, 205, 304]);

const findBlockedError = (error: unknown): OutboundBlockedError | null => {
  let current = error;
  for (let depth = 0; depth < 5 && current instanceof Error; depth += 1) {
    if (current instanceof OutboundBlockedError) return current;
    current = current instanceof AggregateError ? current.errors[0] : current.cause;
  }
  return null;
};

export class ResponseTooLargeError extends Error {
  constructor(maxBytes: number) {
    super(`The response is larger than ${maxBytes} bytes.`);
    this.name = 'ResponseTooLargeError';
  }
}

type CappedBytes = { bytes: Buffer; truncated: boolean };

/** Reads at most `maxBytes` and then stops the transfer. */
export const readBytesCapped = async (response: Response, maxBytes: number): Promise<CappedBytes> => {
  if (!response.body) return { bytes: Buffer.alloc(0), truncated: false };
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let left = maxBytes;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return { bytes: Buffer.concat(chunks), truncated: false };
    if (value.byteLength > left) {
      chunks.push(value.subarray(0, left));
      await reader.cancel().catch(() => undefined);
      return { bytes: Buffer.concat(chunks), truncated: true };
    }
    left -= value.byteLength;
    chunks.push(value);
  }
};

/** Text of the first `maxBytes`. A character cut at the limit is left out. */
export const readTextCapped = async (response: Response, maxBytes: number): Promise<{ text: string; truncated: boolean }> => {
  const { bytes, truncated } = await readBytesCapped(response, maxBytes);
  return { text: new TextDecoder().decode(bytes, { stream: truncated }), truncated };
};

export const readJsonCapped = async (response: Response, maxBytes: number): Promise<unknown> => {
  const { text, truncated } = await readTextCapped(response, maxBytes);
  if (truncated) throw new ResponseTooLargeError(maxBytes);
  return JSON.parse(text);
};

const withLimits = async (
  send: (signal: AbortSignal) => Promise<Response>,
  callerSignal: AbortSignal | null | undefined,
  limits: SafeFetchLimits,
): Promise<Response> => {
  const controller = new AbortController();
  const onCallerAbort = () => {
    const reason: unknown = callerSignal?.reason;
    controller.abort(reason instanceof Error ? reason : new DOMException('The request was aborted.', 'AbortError'));
  };
  const timer = setTimeout(
    () => controller.abort(new DOMException(`No complete response within ${limits.timeoutMs} ms.`, 'TimeoutError')),
    limits.timeoutMs,
  );
  timer.unref();
  const release = () => {
    clearTimeout(timer);
    callerSignal?.removeEventListener('abort', onCallerAbort);
  };
  if (callerSignal?.aborted) onCallerAbort();
  else callerSignal?.addEventListener('abort', onCallerAbort, { once: true });

  try {
    const response = await send(controller.signal);
    if (!response.body || NULL_BODY_STATUSES.has(response.status)) {
      release();
      return response;
    }
    const reader = response.body.getReader();
    let received = 0;
    const body = new ReadableStream<Uint8Array>({
      pull: async (stream) => {
        try {
          const { done, value } = await reader.read();
          if (done) {
            release();
            stream.close();
            return;
          }
          received += value.byteLength;
          if (received > limits.maxBytes) throw new ResponseTooLargeError(limits.maxBytes);
          stream.enqueue(value);
        } catch (error) {
          release();
          stream.error(error);
          controller.abort(error);
        }
      },
      cancel: async (reason) => {
        release();
        await reader.cancel(reason);
      },
    });
    return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers });
  } catch (error) {
    release();
    throw error;
  }
};

export const createOutboundNetwork = (policy: OutboundAddressPolicy): OutboundNetwork => {
  const agent = new Agent({ connect: { lookup: policy.lookup } });

  const guardedFetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    if (typeof input !== 'string' && !(input instanceof URL)) {
      throw new TypeError('A guarded request takes a URL, not a Request object.');
    }
    // An address literal never reaches the lookup, so the text is checked on every call.
    const url = policy.assertUrl(String(input));
    let response: Response;
    try {
      response = await undiciFetch(url, {
        ...init as Parameters<typeof undiciFetch>[1],
        redirect: 'manual',
        dispatcher: agent,
      }) as unknown as Response;
    } catch (error) {
      throw findBlockedError(error) ?? error;
    }
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel().catch(() => undefined);
      throw new Error('HTTP redirect is not allowed.');
    }
    return response;
  };

  return {
    ...policy,
    fetch: guardedFetch as typeof fetch,
    safeFetch: (url, init, limits) => withLimits(
      (signal) => guardedFetch(url, { ...init, signal }),
      init?.signal,
      limits,
    ),
  };
};

export const outboundNetwork: OutboundNetwork = createOutboundNetwork(createOutboundAddressPolicy());

export const safeFetch = outboundNetwork.safeFetch;

const OWN_SERVER_DROPPED_HEADERS = /^(host|forwarded|x-real-ip|x-forwarded-.*)$/i;

/**
 * A request from this server to itself. The path is one that a user wrote, so it must stay on this
 * server, and the forwarding headers that the server trusts from loopback are dropped.
 */
export const fetchOwnServer = async (
  port: number,
  pathWithQuery: string,
  init: RequestInit | undefined,
  limits: SafeFetchLimits,
): Promise<Response> => {
  const origin = `http://127.0.0.1:${port}`;
  if (!/^\/(?![/\\])/.test(pathWithQuery) || pathWithQuery.includes('\\')) {
    throw new OutboundBlockedError('A relative address must start with one "/" and must not contain a backslash.');
  }
  const url = new URL(pathWithQuery, origin);
  if (url.origin !== new URL(origin).origin || url.pathname.startsWith('//')) {
    throw new OutboundBlockedError('A relative address must stay on this server.');
  }
  const headers = new Headers(init?.headers);
  for (const name of [...headers.keys()]) {
    if (OWN_SERVER_DROPPED_HEADERS.test(name)) headers.delete(name);
  }
  return withLimits(async (signal) => {
    const response = await fetch(url, { ...init, headers, signal, redirect: 'manual' });
    if (response.status >= 300 && response.status < 400) {
      await response.body?.cancel().catch(() => undefined);
      throw new Error('HTTP redirect is not allowed.');
    }
    return response;
  }, init?.signal, limits);
};
