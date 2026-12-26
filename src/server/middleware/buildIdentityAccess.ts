import type { Request } from 'express';
import { readSettingsObject, resolveActiveSettingsPath } from '../config/settingsFile';
import { describeApiExposure } from './apiExposureGuard';
import { normalizeAuthRoles, tryAttachAuth } from './auth.middleware';

const LOOPBACK_HOST = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i;

/**
 * Who may read versions, commit and packages: deploy tooling on the same machine, a trusted IP, or an ADMIN or
 * DEVELOPER session. nginx blocks /api/about too, but only where the owner included the snippet. A proxy that
 * forwards no client IP still sends the public Host name.
 */
export function mayReadBuildIdentity(req: Request): boolean {
  let raw: unknown;
  try {
    raw = readSettingsObject(resolveActiveSettingsPath()).apiExposure;
  } catch {
    raw = undefined;
  }
  const { request } = describeApiExposure(req, raw);
  const peer = (request.peerAddress ?? '').toLowerCase();
  const direct = !request.forwardedForPresent && !request.realIpPresent && (peer === '::1' || peer.startsWith('127.'));
  if (direct && LOOPBACK_HOST.test(req.headers.host ?? '')) return true;
  if (request.clientIpTrusted) return true;
  if (!tryAttachAuth(req)) return false;
  const roles = normalizeAuthRoles(req);
  return roles.includes('ADMIN') || roles.includes('DEVELOPER');
}
