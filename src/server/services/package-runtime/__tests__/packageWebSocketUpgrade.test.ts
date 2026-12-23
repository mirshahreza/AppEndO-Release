import http from 'node:http';
import net from 'node:net';
import type { AddressInfo } from 'node:net';
import jwt from 'jsonwebtoken';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ACCESS_COOKIE_NAME, getAccessTokenSecret } from '../../../constants/auth';

const modules = vi.hoisted(() => ({ list: [] as unknown[], ensure: vi.fn(async () => undefined) }));
vi.mock('../packageServerModuleRuntime.service', () => ({
  ensurePackageServerModulesCurrent: modules.ensure,
  getLoadedPackageServerModules: () => modules.list,
}));

import { attachPackageWebSockets, checkPackagesWithSockets } from '../packageWebSocketUpgrade';

const PATH = '/api/demo/socket';
let server: http.Server;
let port = 0;
const handleUpgrade = vi.fn((_req, socket: net.Socket) => {
  socket.end('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n');
});

const token = (claims: Record<string, unknown> = {}) => jwt.sign(
  { sub: 7, email: 'u@example.com', role: 'OPS', roles: ['OPS'], type: 'access', ...claims },
  getAccessTokenSecret(),
);

const open = (options: { path?: string; origin?: string | null; cookie?: string | null; upgrade?: string } = {}): Promise<number> => (
  new Promise((resolve, reject) => {
    const { path = PATH, origin = `http://127.0.0.1:${port}`, cookie = token(), upgrade = 'websocket' } = options;
    const lines = [`GET ${path} HTTP/1.1`, `Host: 127.0.0.1:${port}`, 'Connection: Upgrade', `Upgrade: ${upgrade}`];
    if (origin) lines.push(`Origin: ${origin}`);
    if (cookie) lines.push(`Cookie: other=1; ${ACCESS_COOKIE_NAME}=${cookie}`);
    const socket = net.connect(port, '127.0.0.1', () => socket.write(`${lines.join('\r\n')}\r\n\r\n`));
    let text = '';
    socket.on('data', (chunk) => { text += chunk.toString(); });
    socket.on('close', () => resolve(Number(text.split(' ')[1])));
    socket.on('error', reject);
  })
);

beforeEach(async () => {
  handleUpgrade.mockClear();
  modules.list = [{ webSocketRoutes: [{ path: PATH, roles: ['ADMIN', 'OPS'], handleUpgrade }] }];
  server = http.createServer();
  attachPackageWebSockets(server);
  await new Promise<void>((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  port = (server.address() as AddressInfo).port;
});
afterEach(() => new Promise<void>((resolve) => { server.close(() => resolve()); }));

describe('package WebSocket upgrades (#262)', () => {
  it('hands the socket to the package with the session user', async () => {
    expect(await open()).toBe(101);
    expect(handleUpgrade.mock.calls[0]?.[3 as never]).toEqual({ userId: 7, email: 'u@example.com', roles: ['OPS'] });
  });

  it.each([
    ['an unknown path', { path: '/api/demo/other' }, 404],
    ['another protocol', { upgrade: 'h2c' }, 400],
    ['another site', { origin: 'https://evil.example' }, 403],
    ['no origin', { origin: null }, 403],
    ['no session', { cookie: null }, 401],
    ['a broken token', { cookie: 'nope' }, 401],
  ])('refuses %s', async (_label, options, status) => {
    expect(await open(options)).toBe(status);
    expect(handleUpgrade).not.toHaveBeenCalled();
  });

  it('refuses a refresh token, a background run and a session that must change its password', async () => {
    expect(await open({ cookie: token({ type: 'refresh' }) })).toBe(401);
    expect(await open({ cookie: token({ dg: 'grant' }) })).toBe(401);
    expect(await open({ cookie: token({ mustChangePassword: true }) })).toBe(401);
  });

  it('refuses a user without one of the roles', async () => {
    expect(await open({ cookie: token({ role: 'USER', roles: ['USER'] }) })).toBe(403);
    expect(handleUpgrade).not.toHaveBeenCalled();
  });

  it('closes the socket when the package throws', async () => {
    handleUpgrade.mockImplementationOnce(() => { throw new Error('boom'); });
    expect(await open()).toBe(500);
  });

  it('checks for an uninstall between requests only while a package serves sockets', () => {
    modules.ensure.mockClear();
    checkPackagesWithSockets();
    expect(modules.ensure).toHaveBeenCalledTimes(1);
    modules.list = [{ webSocketRoutes: [] }];
    checkPackagesWithSockets();
    expect(modules.ensure).toHaveBeenCalledTimes(1);
  });
});
