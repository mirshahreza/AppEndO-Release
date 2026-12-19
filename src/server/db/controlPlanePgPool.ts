import { Pool } from 'pg';
import type { ControlPlaneDatabaseSettings } from './controlPlaneDatabase';
import { appendoConnectionName } from '../../shared/appendo/connectionName';

/**
 * The plain `pg` pool that log persistence and older PostgreSQL code use. Only PostgreSQL has one;
 * every other provider returns undefined.
 */
export const createControlPlanePgPool = (settings: ControlPlaneDatabaseSettings): Pool | undefined =>
  settings.provider === 'postgresql'
    ? new Pool({
      connectionString: settings.url,
      application_name: appendoConnectionName(),
      max: 10,
      idleTimeoutMillis: 30_000,
    })
    : undefined;
