import type { Sequelize } from 'sequelize';
import { resolveControlPlanePoolLimits, resolveEdgePoolLimits } from './dbPoolConfig';
import { getControlPlaneSequelize } from './controlPlaneSequelize';
import { listOpenEdgeSequelize } from '../services/data-api/sequelize/edgeSequelizeFactory';

type LivePool = {
  max?: number;
  min?: number;
  idle?: number;
  acquire?: number;
  evict?: number;
  acquireTimeoutMillis?: number;
};

const poolOf = (sequelize: Sequelize): LivePool | null => {
  const manager = sequelize.connectionManager as { pool?: LivePool };
  return manager.pool ?? null;
};

const tune = (
  sequelize: Sequelize,
  limits: { max: number; min: number; idle: number; acquire?: number; evict?: number },
): boolean => {
  const pool = poolOf(sequelize);
  if (!pool) {
    return false;
  }
  if (typeof pool.max === 'number') {
    pool.max = limits.max;
  }
  if (typeof pool.min === 'number') {
    pool.min = limits.min;
  }
  if (typeof pool.idle === 'number') {
    pool.idle = limits.idle;
  }
  if (limits.acquire != null && typeof pool.acquire === 'number') {
    pool.acquire = limits.acquire;
  }
  if (limits.acquire != null && typeof pool.acquireTimeoutMillis === 'number') {
    pool.acquireTimeoutMillis = limits.acquire;
  }
  if (limits.evict != null && typeof pool.evict === 'number') {
    pool.evict = limits.evict;
  }
  return typeof pool.max === 'number';
};

/** Updates pools that are already open. New pools read the same limits at creation. */
export const applyLiveDbPools = (): { edge: boolean; controlPlane: boolean } => {
  const edgeLimits = resolveEdgePoolLimits();
  const controlLimits = resolveControlPlanePoolLimits();
  let edge = false;
  for (const sequelize of listOpenEdgeSequelize()) {
    edge = tune(sequelize, edgeLimits) || edge;
  }
  let controlPlane = false;
  try {
    controlPlane = tune(getControlPlaneSequelize(), controlLimits);
  } catch {
    controlPlane = false;
  }
  return { edge, controlPlane };
};
