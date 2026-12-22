import type { Server } from 'http';
import { describe, expect, it } from 'vitest';
import {
  applyHttpServerTimeouts,
  HTTP_HEADERS_TIMEOUT_MS,
  HTTP_KEEP_ALIVE_TIMEOUT_MS,
  HTTP_REQUEST_TIMEOUT_MS,
} from '../app';

describe('http server timeouts', () => {
  it('keeps idle proxies from racing Node and still allows a large upload body', () => {
    const server = {
      keepAliveTimeout: 0,
      headersTimeout: 0,
      requestTimeout: 0,
    } as Server;
    applyHttpServerTimeouts(server);
    expect(server.keepAliveTimeout).toBe(HTTP_KEEP_ALIVE_TIMEOUT_MS);
    expect(server.keepAliveTimeout).toBe(65_000);
    expect(server.headersTimeout).toBe(HTTP_HEADERS_TIMEOUT_MS);
    expect(server.headersTimeout).toBeGreaterThan(server.keepAliveTimeout);
    expect(server.requestTimeout).toBe(HTTP_REQUEST_TIMEOUT_MS);
    expect(server.requestTimeout).toBe(300_000);
  });
});
