import type { Express } from 'express';
import { buildAboutPayload, sqlServerAboutProbe, type AboutDatabaseProbe } from '../services/about/about.service';

async function controlPlaneProbe(): Promise<AboutDatabaseProbe | undefined> {
  try {
    const { getControlPlaneSequelize, isControlPlaneSequelizeOpen } = await import('../db/controlPlaneSequelize');
    if (!isControlPlaneSequelizeOpen()) return undefined;
    const { readControlPlaneDatabaseSettings } = await import('../db/controlPlaneDatabase');
    const { resolveActiveSettingsPath } = await import('../config/settingsFile');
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
  app.get('/api/about', async (_req, res) => {
    const payload = await buildAboutPayload({ probe: await controlPlaneProbe(), workers: await workersStatus() });
    res.json(payload);
  });
}
