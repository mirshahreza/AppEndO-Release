import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { executeHttpCall } from '../../services/http-connections/outboundHttpCall';
import { startGuardedForwardProxy } from '../guardedForwardProxy';
import { createOutboundAddressPolicy, parseAllowedPrivateTargets } from '../outboundAddress';
import { createOutboundNetwork, fetchOwnServer, readTextCapped } from '../safeFetch';

const PUBLIC_V4 = '93.184.215.14';
const LIMITS = { timeoutMs: 2_000, maxBytes: 1_000 };

type Seen = { method?: string; url?: string; host?: string; headers: http.IncomingHttpHeaders; body: string };
let seen: Seen[] = [];
let port = 0;
let closedEarly = 0;

const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (chunk) => { body += chunk; });
  req.on('end', () => {
    seen.push({ method: req.method, url: req.url, host: req.headers.host, headers: req.headers, body });
    if (req.url === '/redirect') {
      res.writeHead(302, { Location: '/ok' }).end();
    } else if (req.url === '/endless') {
      const timer = setInterval(() => res.write('x'.repeat(4_000)), 5);
      res.on('close', () => { clearInterval(timer); closedEarly += 1; });
    } else if (req.url === '/stalled') {
      res.write('start');
    } else {
      res.end('{"ok":true}');
    }
  });
});

beforeAll(async () => {
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  port = (server.address() as AddressInfo).port;
});
afterEach(() => { seen = []; });
afterAll(() => { server.closeAllConnections(); server.close(); });

/** `answers` holds one DNS answer per lookup; the last one repeats. */
const networkFor = (answers: string[], allowed: string[] = []) => {
  const resolve = vi.fn(async () => {
    const address = answers.length > 1 ? answers.shift()! : answers[0];
    return [{ address, family: 4 }];
  });
  const targets = parseAllowedPrivateTargets(allowed);
  return { resolve, network: createOutboundNetwork(createOutboundAddressPolicy({ resolve, allowedTargets: () => targets })) };
};
const local = () => networkFor(['127.0.0.1'], ['127.0.0.1']).network;

describe('guarded connection', () => {
  it('refuses at connect time when the name was public at the check and private at the connection', async () => {
    const { network, resolve } = networkFor([PUBLIC_V4, '127.0.0.1']);
    const url = await network.validateUrl(`http://rebind.example:${port}/ok`);
    await expect(network.fetch(url)).rejects.toThrow('blocked address: 127.0.0.1');
    expect(resolve).toHaveBeenCalledTimes(2);
    expect(seen).toHaveLength(0);
  });

  it('refuses the same change on the GET-with-body path', async () => {
    const { network } = networkFor([PUBLIC_V4, '127.0.0.1']);
    const url = await network.validateUrl(`http://rebind.example:${port}/ok`);
    await expect(executeHttpCall('GET', url, {}, '{}', network)).rejects.toThrow('blocked address: 127.0.0.1');
    await expect(executeHttpCall('GET', new URL(`http://127.0.0.1:${port}/ok`), {}, '{}', network)).rejects.toThrow('blocked address');
    expect(seen).toHaveLength(0);
  });

  it('refuses an address literal, which never reaches the lookup', async () => {
    const { network } = networkFor([PUBLIC_V4]);
    await expect(network.fetch(`http://127.0.0.1:${port}/ok`)).rejects.toThrow('blocked address');
    expect(seen).toHaveLength(0);
  });

  it('connects through the checked lookup and keeps the original host name', async () => {
    const response = await local().fetch(`http://erp.example:${port}/ok`, { method: 'POST', body: 'a=1', headers: new Headers({ 'X-Key': 'k' }) });
    expect(await response.json()).toEqual({ ok: true });
    expect(seen[0]).toMatchObject({ method: 'POST', host: `erp.example:${port}`, body: 'a=1' });
    expect(seen[0].headers['x-key']).toBe('k');

    const withBody = await executeHttpCall('GET', new URL(`http://erp.example:${port}/ok`), {}, '{"q":1}', local());
    expect(withBody).toMatchObject({ status: 200, body: { ok: true }, truncated: false });
    expect(seen[1]).toMatchObject({ method: 'GET', host: `erp.example:${port}`, body: '{"q":1}' });
  });

  it('does not follow a redirect', async () => {
    await expect(local().fetch(`http://erp.example:${port}/redirect`)).rejects.toThrow('redirect');
    expect(seen).toHaveLength(1);
  });
});

describe('limits', () => {
  it('stops an endless body at the size limit', async () => {
    const before = closedEarly;
    const response = await local().safeFetch(`http://erp.example:${port}/endless`, undefined, LIMITS);
    await expect(response.text()).rejects.toThrow('larger than 1000 bytes');
    await vi.waitFor(() => expect(closedEarly).toBe(before + 1));

    const cut = await readTextCapped(await local().fetch(`http://erp.example:${port}/endless`), 1_000);
    expect(cut).toEqual({ text: 'x'.repeat(1_000), truncated: true });
    await vi.waitFor(() => expect(closedEarly).toBe(before + 2));
  });

  it('cuts an endless body on the GET-with-body path', async () => {
    const result = await executeHttpCall('GET', new URL(`http://erp.example:${port}/endless`), {}, '{}', {
      ...local(),
    });
    expect(result.truncated).toBe(true);
    expect(result.body).toHaveLength(200_000);
  }, 20_000);

  it('applies the time limit to the body too', async () => {
    const response = await local().safeFetch(`http://erp.example:${port}/stalled`, undefined, { ...LIMITS, timeoutMs: 150 });
    await expect(response.text()).rejects.toThrow('No complete response within 150 ms');
  });

  it('stops when the caller aborts', async () => {
    const controller = new AbortController();
    const response = await local().safeFetch(`http://erp.example:${port}/stalled`, { signal: controller.signal }, LIMITS);
    controller.abort();
    await expect(response.text()).rejects.toThrow('aborted');
  });

  it('leaves out a character cut at the limit', async () => {
    expect(await readTextCapped(new Response('aé'), 2)).toEqual({ text: 'a', truncated: true });
    expect(await readTextCapped(new Response('aé'), 3)).toEqual({ text: 'aé', truncated: false });
  });
});

describe('fetchOwnServer', () => {
  it.each(['ok', '//evil.example/x', '/\\evil.example/x', '/a\\b', '/.//evil.example', 'http://evil.example/', ''])('refuses %j', async (path) => {
    await expect(fetchOwnServer(port, path, undefined, LIMITS)).rejects.toThrow('relative address');
    expect(seen).toHaveLength(0);
  });

  it('reaches this server, without forged forwarding headers, and does not follow a redirect', async () => {
    const response = await fetchOwnServer(port, '/ok?a=1', { headers: { 'X-Forwarded-For': '10.0.0.1', 'X-Real-IP': '10.0.0.1', 'X-Test': '1' } }, LIMITS);
    expect(await response.json()).toEqual({ ok: true });
    expect(seen[0].url).toBe('/ok?a=1');
    expect(seen[0].headers['x-test']).toBe('1');
    expect(seen[0].headers['x-forwarded-for']).toBeUndefined();
    expect(seen[0].headers['x-real-ip']).toBeUndefined();
    await expect(fetchOwnServer(port, '/redirect', undefined, LIMITS)).rejects.toThrow('redirect');
  });
});

describe('guarded forward proxy for the headless browser', () => {
  const viaProxy = (proxyUrl: string, options: http.RequestOptions) => new Promise<{ status: number; body: string }>((resolve, reject) => {
    const target = new URL(proxyUrl);
    const req = http.request({ host: target.hostname, port: target.port, agent: false, ...options }, (res) => {
      let body = '';
      res.on('data', (chunk) => { body += chunk; });
      res.on('end', () => resolve({ status: res.statusCode ?? 0, body }));
    });
    req.on('connect', (res, socket) => { socket.destroy(); resolve({ status: res.statusCode ?? 0, body: '' }); });
    req.on('error', reject);
    req.end();
  });

  it('needs its password, forwards an allowed target, and refuses a private one', async () => {
    const open = await startGuardedForwardProxy(local());
    const closed = await startGuardedForwardProxy(networkFor(['127.0.0.1']).network);
    try {
      const auth = (proxy: typeof open) => ({ 'Proxy-Authorization': `Basic ${Buffer.from(`${proxy.username}:${proxy.password}`).toString('base64')}` });
      const plain = `http://erp.example:${port}/ok`;
      expect((await viaProxy(open.server, { path: plain })).status).toBe(407);
      expect((await viaProxy(open.server, { method: 'CONNECT', path: `erp.example:${port}` })).status).toBe(407);
      expect(seen).toHaveLength(0);

      expect(await viaProxy(open.server, { path: plain, headers: auth(open) })).toEqual({ status: 200, body: '{"ok":true}' });
      expect(seen[0].headers['proxy-authorization']).toBeUndefined();
      expect((await viaProxy(open.server, { method: 'CONNECT', path: `erp.example:${port}`, headers: auth(open) })).status).toBe(200);

      seen = [];
      expect((await viaProxy(closed.server, { path: plain, headers: auth(closed) })).status).toBe(502);
      expect((await viaProxy(closed.server, { path: `http://127.0.0.1:${port}/ok`, headers: auth(closed) })).status).toBe(403);
      expect((await viaProxy(closed.server, { method: 'CONNECT', path: `erp.example:${port}`, headers: auth(closed) })).status).toBe(502);
      expect((await viaProxy(closed.server, { method: 'CONNECT', path: `127.0.0.1:${port}`, headers: auth(closed) })).status).toBe(403);
      expect(seen).toHaveLength(0);
    } finally {
      await Promise.all([open.close(), closed.close()]);
    }
  });
});
