import type { Express, Request } from 'express';
import { readSettingsObject, resolveActiveSettingsPath } from '../config/settingsFile';
import { describeApiExposure } from '../middleware/apiExposureGuard';
import { tryAttachAuth } from '../middleware/auth.middleware';
import { buildAboutPayload, sqlServerAboutProbe, type AboutDatabaseProbe } from '../services/about/about.service';

async function controlPlaneProbe(): Promise<AboutDatabaseProbe | undefined> {
  try {
    const { getControlPlaneSequelize, isControlPlaneSequelizeOpen } = await import('../db/controlPlaneSequelize');
    if (!isControlPlaneSequelizeOpen()) return undefined;
    const { readControlPlaneDatabaseSettings } = await import('../db/controlPlaneDatabase');
    if (readControlPlaneDatabaseSettings(resolveActiveSettingsPath()).provider !== 'sqlserver') return undefined;
    const { QueryTypes } = await import('sequelize');
    const sequelize = getControlPlaneSequelize();
    return sqlServerAboutProbe(<T>(sql: string) => sequelize.query<T & object>(sql, { type: QueryTypes.SELECT }) as Promise<T[]>);
  } catch {
    return undefined;
  }
}

async function workersStatus(): Promise<{ leader: boolean; running: boolean }> {
  try {
    const { getClusterBackgroundWorkersStatus } = await import('../services/background-workers/clusterBackgroundWorkers');
    const status = getClusterBackgroundWorkersStatus();
    return { leader: status.leader, running: status.running };
  } catch {
    return { leader: false, running: false };
  }
}

const LOOPBACK_HOST = /^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i;

/**
 * Deploy tooling on the same machine, a trusted IP, or a signed-in user. nginx blocks the path too, but only
 * where the owner included the snippet. A proxy that forwards no client IP still sends the public Host name.
 */
function mayReadAbout(req: Request): boolean {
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
  return request.clientIpTrusted || tryAttachAuth(req);
}

/** `GET /api/about`: product, version, commit, packages, last migration, slot, worker lock. No secrets or paths. */
export function mountAboutRoute(app: Express): void {
  app.get('/api/about', async (req, res) => {
    if (!mayReadAbout(req)) {
      res.status(403).json({ success: false, error: 'This endpoint answers only on the server itself or to a signed-in user.' });
      return;
    }
    const payload = await buildAboutPayload({ probe: await controlPlaneProbe(), workers: await workersStatus() });
    res.json(payload);
  });
}
