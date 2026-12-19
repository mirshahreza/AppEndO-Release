import fs from 'node:fs';
import path from 'node:path';
import { QueryTypes, type Sequelize } from 'sequelize';
import { logger } from '../../core/logging/Logger';

const BASELINE_IN_REPO = path.join('changes', 'baseline', '0000_baseline.sql');

const BASELINE_IN_RELEASE = path.join('db', 'baseline', '0000_baseline.sql');

/**
 * The file `APPENDO_DB_BASELINE` names, else `changes/baseline/0000_baseline.sql` in the repository, else
 * `db/baseline/0000_baseline.sql` in a release (next to `dist/`, where `node dist/server.cjs` runs).
 */
export const resolveControlPlaneBaselinePath = (): string | undefined => {
  const scriptDir = process.argv[1] ? path.dirname(path.resolve(process.argv[1])) : undefined;
  const candidates = [
    process.env.APPENDO_DB_BASELINE?.trim(),
    path.join(process.cwd(), BASELINE_IN_REPO),
    path.join(process.cwd(), BASELINE_IN_RELEASE),
    scriptDir ? path.join(scriptDir, '..', BASELINE_IN_RELEASE) : undefined,
  ];
  return candidates.find((candidate): candidate is string => Boolean(candidate) && fs.existsSync(candidate!));
};

/**
 * On a SQL Server database that has no `base_*` table yet, run the control-plane baseline, so a new
 * install has exactly the schema `changes/` and check 5 of `ci:local` expect. A database that already
 * has a control-plane table is left alone. Returns whether the baseline ran.
 */
export const applySqlServerBaselineToEmptyDatabase = async (sequelize: Sequelize): Promise<boolean> => {
  if (sequelize.getDialect() !== 'mssql') {
    return false;
  }
  const rows = await sequelize.query<{ n: number }>(
    "SELECT COUNT(*) AS n FROM sys.tables WHERE name LIKE N'base[_]%'",
    { type: QueryTypes.SELECT },
  );
  if (Number(rows[0]?.n ?? 0) > 0) {
    return false;
  }
  const baselinePath = resolveControlPlaneBaselinePath();
  if (!baselinePath) {
    logger.warn('Server', 'Control-plane baseline not found; creating the control-plane tables from the models.');
    return false;
  }
  await sequelize.query(fs.readFileSync(baselinePath, 'utf8'), { raw: true });
  return true;
};
