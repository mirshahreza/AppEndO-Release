import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { INSTALL_SETUP_TOKEN_HEADER } from '../../shared/api/contracts/install/types';

/**
 * #327 L12 — whoever reaches an unfinished install first would own it. So the setup routes ask for a
 * token that only the server console shows, made anew at every start. A browser on the server itself
 * needs none, except in production.
 */
const token = randomBytes(24).toString('base64url');

export const installSetupToken = (): string => token;

const LOOPBACK_ADDRESSES = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const LOOPBACK_HOSTNAMES = new Set(['127.0.0.1', 'localhost', '[::1]']);
const PROXY_HEADERS = ['x-forwarded-for', 'x-forwarded-host', 'x-real-ip', 'forwarded', 'via'];

const hostnameOf = (value: string): string => {
  try {
    return new URL(value).hostname.toLowerCase();
  } catch {
    return '';
  }
};

/** The same machine, with nothing in between: no proxy, and no page of another site or a rebound name. */
const isDirectLoopback = (req: Request): boolean => (
  LOOPBACK_ADDRESSES.has(req.socket.remoteAddress ?? '')
  && !PROXY_HEADERS.some((name) => req.headers[name] !== undefined)
  && LOOPBACK_HOSTNAMES.has(hostnameOf(`http://${req.headers.host ?? ''}`))
  && (req.headers.origin === undefined || LOOPBACK_HOSTNAMES.has(hostnameOf(req.headers.origin)))
);

const digest = (value: string): Buffer => createHash('sha256').update(value).digest();

/** True when this caller still has to show the setup token. */
export const needsInstallSetupToken = (req: Request, nodeEnv: string): boolean => {
  if (nodeEnv !== 'production' && isDirectLoopback(req)) return false;
  const presented = req.headers[INSTALL_SETUP_TOKEN_HEADER];
  return typeof presented !== 'string' || !timingSafeEqual(digest(presented.trim()), digest(token));
};

export const requireInstallSetupToken = (readNodeEnv: () => string): RequestHandler => (
  (req: Request, res: Response, next: NextFunction): void => {
    if (!needsInstallSetupToken(req, readNodeEnv())) {
      next();
      return;
    }
    res.status(403).json({
      success: false,
      code: 'INSTALL_SETUP_TOKEN_REQUIRED',
      error: 'Enter the setup token that the server printed in its console.',
    });
  }
);

export const announceInstallSetupToken = (log: (line: string) => void = console.log): void => {
  log(`[AppEndO] Setup token: ${token}`);
  log('[AppEndO] /install asks for it when it is opened from another machine, and always in production.');
};
