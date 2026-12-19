import { Pool } from 'pg';
import { toPgPoolConfig } from '../src/server/config/env';
import { SETTINGS_PATH } from '../src/server/config/settingsFile';
import { initControlPlanePool, closeControlPlanePool } from '../src/server/db/controlPlane';
import { ensureControlPlaneInitialized } from '../src/server/db/controlPlaneInit';
import { fromDbId } from '../src/server/db/controlPlaneDbValues';
import { loadUserRoles } from '../src/server/domain/users/userQueryHelpers';
import { getUserModel } from '../src/server/domain/users/userSequelizeModels';

const main = async () => {
  const pool = new Pool(toPgPoolConfig());
  initControlPlanePool(pool);

  try {
    await pool.query('SELECT 1');
    await ensureControlPlaneInitialized(SETTINGS_PATH);

    const tables = await pool.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name",
    );
    const users = await getUserModel().findAll({ limit: 5, order: [['id', 'ASC']], attributes: ['id', 'email'], raw: true });

    console.log('Database initialized successfully.');
    console.log('Tables:', tables.rows.map((x) => x.table_name));
    console.log('Seed users:', await Promise.all(users.map(async (user) => ({
      id: String(user.id),
      email: user.email,
      roles: await loadUserRoles(fromDbId(user.id)),
    }))));
  } finally {
    await closeControlPlanePool(pool);
  }
};

main().catch((error) => {
  console.error('db:init failed:', error?.message || error);
  process.exit(1);
});
