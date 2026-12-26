import type { Express } from 'express';
import { resolveActiveSettingsPath } from '../config/settingsFile';
import { mayReadBuildIdentity } from '../middleware/buildIdentityAccess';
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

/** `GET /api/about`: product, version, commit, packages, last migration, slot, worker lock. No secrets or paths. */
export function mountAboutRoute(app: Express): void {
  app.get('/api/about', async (req, res) => {
    if (!mayReadBuildIdentity(req)) {
      res.status(403).json({ success: false, error: 'This endpoint answers only on the server itself or to an admin or developer.' });
      return;
    }
    const payload = await buildAboutPayload({ probe: await controlPlaneProbe(), workers: await workersStatus() });
    res.json(payload);
  });
}
