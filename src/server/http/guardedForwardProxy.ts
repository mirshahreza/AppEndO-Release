import { randomBytes, timingSafeEqual } from 'node:crypto';
import http, { type IncomingMessage } from 'node:http';
import net, { type AddressInfo, type Socket } from 'node:net';
import type { OutboundAddressPolicy } from './outboundAddress';

export type GuardedForwardProxy = { server: string; username: string; password: string; close: () => Promise<void> };

const HOP_HEADERS = /^(proxy-.*|connection|keep-alive|te|trailer|upgrade)$/i;

/**
 * A short-lived local proxy for a headless browser. A browser resolves names and follows redirects by
 * itself; behind this proxy each of its connections goes through the guarded lookup. The random
 * password keeps other local programs out.
 */
export const startGuardedForwardProxy = async (
  policy: Pick<OutboundAddressPolicy, 'assertUrl' | 'lookup'>,
): Promise<GuardedForwardProxy> => {
  const username = 'browser';
  const password = randomBytes(24).toString('hex');
  const expected = Buffer.from(`Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`);
  const isAuthorized = (req: IncomingMessage): boolean => {
    const given = Buffer.from(req.headers['proxy-authorization'] ?? '');
    return given.length === expected.length && timingSafeEqual(given, expected);
  };
  const sockets = new Set<Socket>();
  const track = (socket: Socket) => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
  };

  const server = http.createServer((req, res) => {
    const refuse = (status: number, headers: Record<string, string> = {}) => {
      if (res.headersSent) res.destroy();
      else res.writeHead(status, headers).end();
    };
    if (!isAuthorized(req)) {
      refuse(407, { 'Proxy-Authenticate': 'Basic realm="browser"' });
      return;
    }
    let url: URL;
    try {
      url = policy.assertUrl(req.url ?? '');
    } catch {
      refuse(403);
      return;
    }
    if (url.protocol !== 'http:') {
      refuse(400);
      return;
    }
    const headers = Object.fromEntries(Object.entries(req.headers).filter(([name]) => !HOP_HEADERS.test(name)));
    const upstream = http.request({
      hostname: url.hostname.replace(/^\[|\]$/g, ''),
      port: Number(url.port || 80),
      path: `${url.pathname}${url.search}`,
      method: req.method,
      headers,
      lookup: policy.lookup,
      agent: false,
    }, (answer) => {
      res.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.on('error', () => res.destroy());
      answer.pipe(res);
    });
    upstream.on('error', () => refuse(502));
    res.on('close', () => upstream.destroy());
    req.pipe(upstream);
  });

  server.on('connection', track);
  server.on('connect', (req: IncomingMessage, client: Socket, head: Buffer) => {
    client.on('error', () => client.destroy());
    const refuse = (statusLine: string) => client.end(`HTTP/1.1 ${statusLine}\r\nContent-Length: 0\r\n\r\n`);
    if (!isAuthorized(req)) {
      refuse('407 Proxy Authentication Required\r\nProxy-Authenticate: Basic realm="browser"');
      return;
    }
    let url: URL;
    try {
      url = policy.assertUrl(`http://${req.url ?? ''}`);
    } catch {
      refuse('403 Forbidden');
      return;
    }
    const upstream = net.connect({
      host: url.hostname.replace(/^\[|\]$/g, ''),
      port: Number(url.port || 80),
      lookup: policy.lookup,
    });
    track(upstream);
    let connected = false;
    upstream.once('connect', () => {
      connected = true;
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      if (head.length > 0) upstream.write(head);
      client.pipe(upstream).pipe(client);
    });
    upstream.on('error', () => {
      if (connected) client.destroy();
      else refuse('502 Bad Gateway');
    });
    client.on('close', () => upstream.destroy());
    upstream.on('close', () => { if (connected) client.destroy(); });
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return {
    server: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    username,
    password,
    close: () => new Promise<void>((resolve) => {
      server.close(() => resolve());
      for (const socket of sockets) socket.destroy();
    }),
  };
};
