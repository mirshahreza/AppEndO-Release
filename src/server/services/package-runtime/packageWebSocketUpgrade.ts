import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import jwt from 'jsonwebtoken';
import { logger } from '../../../core/logging/Logger';
import { env } from '../../config/env';
import { ACCESS_COOKIE_NAME, getAccessTokenSecret } from '../../constants/auth';
import { toJwtAuthPayload } from '../../middleware/auth.middleware';
import { isCsrfOriginAllowed, readCsrfTrustedOrigins } from '../../middleware/csrfOriginGuard.middleware';
import { activeNodeHasFeature } from '../node/activeNode';
import {
  ensurePackageServerModulesCurrent,
  getLoadedPackageServerModules,
  type PackageWebSocketAuth,
  type PackageWebSocketRoute,
} from './packageServerModuleRuntime.service';

/**
 * WebSocket front door for package server modules (#262).
 *
 * A module exports `webSocketRoutes`. The platform matches the path, then checks the origin, the
 * session cookie and the route's roles, and only then hands the raw socket to the package. A request
 * nobody owns is closed with 404: the platform itself serves no WebSocket.
 */

const STATUS_TEXT: Record<number, string> = {
  400: 'Bad Request',
  401: 'Unauthorized',
  403: 'Forbidden',
  404: 'Not Found',
  500: 'Internal Server Error',
};

const refuse = (socket: Duplex, status: number): void => {
  if (socket.destroyed) return;
  socket.end(`HTTP/1.1 ${status} ${STATUS_TEXT[status] ?? 'Error'}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
};

const singleHeader = (value: string | string[] | undefined): string | null => (
  Array.isArray(value) ? value[0] ?? null : value ?? null
);

const readCookie = (header: string | undefined, name: string): string | null => {
  for (const part of (header ?? '').split(';')) {
    const index = part.indexOf('=');
    if (index < 0 || part.slice(0, index).trim() !== name) continue;
    const raw = part.slice(index + 1).trim();
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }
  return null;
};

const requestUrl = (req: IncomingMessage): URL | null => {
  try {
    return new URL(req.url ?? '', 'http://appendo.local');
  } catch {
    return null;
  }
};

/** Only a browser on this site may open a socket: a session cookie alone is not enough. */
const isOriginAllowed = (req: IncomingMessage): boolean => {
  const origin = singleHeader(req.headers.origin);
  if (!origin) return false;
  let requestHostname = '';
  try {
    requestHostname = new URL(`http://${singleHeader(req.headers.host) ?? ''}`).hostname;
  } catch {
    return false;
  }
  return isCsrfOriginAllowed({
    // The guard checks state-changing methods; a socket can do anything, so it counts as one.
    method: 'POST',
    hasSessionCookie: true,
    secFetchSite: singleHeader(req.headers['sec-fetch-site']),
    origin,
    referer: null,
    requestHostname,
    isProduction: env.isProduction,
    trustedOrigins: readCsrfTrustedOrigins(),
  });
};

/** The signed-in user of an upgrade request, from the HttpOnly session cookie only. */
export const authenticateWebSocketRequest = (req: IncomingMessage): PackageWebSocketAuth | null => {
  const token = readCookie(req.headers.cookie, ACCESS_COOKIE_NAME);
  if (!token) return null;
  try {
    const payload = toJwtAuthPayload(jwt.verify(token, getAccessTokenSecret()));
    // A background run's token and a session that must change its password open no socket.
    if (!payload || payload.type !== 'access' || payload.delegatedGrantId || payload.mustChangePassword) return null;
    const roles = (payload.roles?.length ? payload.roles : [payload.role]).map((role) => role.toUpperCase());
    return { userId: payload.sub, email: payload.email, roles };
  } catch {
    return null;
  }
};

const findRoute = (pathname: string): PackageWebSocketRoute | null => {
  for (const item of getLoadedPackageServerModules()) {
    const route = item.webSocketRoutes.find((entry) => entry.path === pathname);
    if (route) return route;
  }
  return null;
};

export async function handlePackageWebSocketUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): Promise<void> {
  // A peer that drops the connection while the checks run must not crash the process.
  const onEarlyError = () => socket.destroy();
  socket.on('error', onEarlyError);
  try {
    if ((singleHeader(req.headers.upgrade) ?? '').toLowerCase() !== 'websocket') {
      refuse(socket, 400);
      return;
    }
    if (!activeNodeHasFeature('apps')) {
      refuse(socket, 404);
      return;
    }
    await ensurePackageServerModulesCurrent();
    const url = requestUrl(req);
    const route = url ? findRoute(url.pathname) : null;
    if (!route) {
      refuse(socket, 404);
      return;
    }
    if (!isOriginAllowed(req)) {
      refuse(socket, 403);
      return;
    }
    const auth = authenticateWebSocketRequest(req);
    if (!auth) {
      refuse(socket, 401);
      return;
    }
    if (route.roles.length > 0 && !route.roles.some((role) => auth.roles.includes(role.toUpperCase()))) {
      refuse(socket, 403);
      return;
    }
    if (socket.destroyed) return;
    await route.handleUpgrade(req, socket, head, auth);
    socket.off('error', onEarlyError);
  } catch (error) {
    logger.error('PackageWebSocket', `Upgrade failed: ${error instanceof Error ? error.message : String(error)}`);
    refuse(socket, 500);
  }
}

/** How often a package that serves sockets is checked for uninstall, disable or upgrade. */
const OPEN_SOCKET_CHECK_MS = 5_000;

/** Routes are re-read by the next request; an open socket sends none, so its package is checked on a timer. */
export function checkPackagesWithSockets(): void {
  if (!getLoadedPackageServerModules().some((item) => item.webSocketRoutes.length > 0)) return;
  void ensurePackageServerModulesCurrent().catch((error) => {
    logger.warn('PackageWebSocket', `Package check failed: ${error instanceof Error ? error.message : String(error)}`);
  });
}

export function attachPackageWebSockets(server: Server): void {
  server.on('upgrade', (req, socket, head) => {
    void handlePackageWebSocketUpgrade(req, socket, head);
  });
  const timer = setInterval(checkPackagesWithSockets, OPEN_SOCKET_CHECK_MS);
  timer.unref();
  server.on('close', () => clearInterval(timer));
}
