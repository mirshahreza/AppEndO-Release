import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Sequelize } from 'sequelize';
import { createControlPlaneSequelize } from '../db/controlPlaneSequelize';
import { ensureControlPlaneOwnedTables } from '../db/controlPlaneOwnedTables';

/**
 * A throw-away control plane in a temp file. Use it with a `vi.mock` that returns `connect()` from
 * `getControlPlaneSequelize`, so a test never reaches the database in settings.json.
 */
export const createSqliteControlPlane = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-auth-test-'));
  const url = `file:${path.join(dir, 'control.db').replace(/\\/g, '/')}`;
  const open: Sequelize[] = [];
  return {
    /** Every call is another connection to the same file, like another server. */
    connect: (): Sequelize => {
      const sequelize = createControlPlaneSequelize({ provider: 'sqlite', url });
      open.push(sequelize);
      return sequelize;
    },
    createTables: async (sequelize: Sequelize): Promise<void> => {
      await ensureControlPlaneOwnedTables(sequelize);
    },
    remove: async (): Promise<void> => {
      await Promise.all(open.map((sequelize) => sequelize.close()));
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
};
