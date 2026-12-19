// Drops the throwaway databases that `ci:local` creates (named AppEndOCiLocal<14-digit stamp>Cols, …E2e,
// …Ready, …Rel, …Etl*). Only names that match AppEndOCiLocal<stamp>[A-Za-z0-9]* are ever touched.
//
//   node scripts/ci/drop-ci-databases.mjs AppEndOCiLocal20261205053450
//       one run's databases (run-local.sh calls this when the run ends)
//   node scripts/ci/drop-ci-databases.mjs --all-ci-local
//       every AppEndOCiLocal* database, live or not (manual clean-up when nothing is running)
//   node scripts/ci/drop-ci-databases.mjs --sweep [--keep-stamp <14 digits>]... [--older-than-minutes N]
//       leftovers of killed runs, safe next to runs that are still going: skips a database that has a user
//       session, is younger than N minutes (default CI_LOCAL_SWEEP_MIN_AGE_MINUTES or 180, so a run that
//       started before the lock existed is not touched), has a --keep-stamp, or belongs to the live
//       lock holder. Uses a plain DROP DATABASE, which SQL Server refuses while the database is in use.
//
// Exit code 1 when any drop failed (each name is tried on its own, then once more), so a leak is visible.
import sql from 'mssql';
import { ciSqlServerConnection } from './mssqlCiServer.mjs';
import { liveHolderStamp } from './ci-local-lock.mjs';

const NAME = /^AppEndOCiLocal(\d{14})[A-Za-z0-9]*$/;
const argv = process.argv.slice(2);
const mode = argv[0] ?? '';
const sweep = mode === '--sweep';
const all = mode === '--all-ci-local';
if (!sweep && !all && !/^AppEndOCiLocal\d{14}$/.test(mode)) {
  console.error('usage: drop-ci-databases.mjs AppEndOCiLocal<14-digit stamp> | --all-ci-local | --sweep [--keep-stamp S]... [--older-than-minutes N]');
  process.exit(2);
}

const keepStamps = new Set();
let minAgeMinutes = Number(process.env.CI_LOCAL_SWEEP_MIN_AGE_MINUTES || 180);
for (let i = 1; i < argv.length; i += 1) {
  if (argv[i] === '--keep-stamp') keepStamps.add(argv[(i += 1)] ?? '');
  else if (argv[i] === '--older-than-minutes') minAgeMinutes = Number(argv[(i += 1)]);
  else {
    console.error(`unknown argument ${argv[i]}`);
    process.exit(2);
  }
}
if (sweep) {
  const holder = liveHolderStamp();
  if (holder) keepStamps.add(holder);
}
const prefix = all || sweep ? 'AppEndOCiLocal' : mode;

const pool = await new sql.ConnectionPool({
  ...ciSqlServerConnection(),
  user: 'sa',
  password: process.env.MSSQL_SA_PASSWORD ?? '',
  database: 'master',
}).connect();

async function dropOne(name) {
  const text = sweep
    ? `DROP DATABASE [${name}];`
    : `ALTER DATABASE [${name}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; DROP DATABASE [${name}];`;
  await pool.request().query(text);
}

const failed = [];
try {
  const rows = (await pool.request()
    .input('pattern', sql.NVarChar, `${prefix}%`)
    .query(`SELECT d.name,
        DATEDIFF(MINUTE, d.create_date, GETDATE()) AS age_minutes,
        (SELECT COUNT(*) FROM sys.dm_exec_sessions s WHERE s.database_id = d.database_id AND s.is_user_process = 1) AS sessions
      FROM sys.databases d WHERE d.name LIKE @pattern ORDER BY d.name`)).recordset;
  for (const { name, age_minutes: ageMinutes, sessions } of rows) {
    const match = NAME.exec(name);
    if (!match) continue;
    if (sweep) {
      if (keepStamps.has(match[1])) { console.log(`kept ${name} (its run is live or is this run)`); continue; }
      if (sessions > 0) { console.log(`kept ${name} (${sessions} open session(s))`); continue; }
      if (ageMinutes < minAgeMinutes) { console.log(`kept ${name} (created ${ageMinutes} min ago, younger than ${minAgeMinutes})`); continue; }
    }
    let error;
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      try {
        await dropOne(name);
        error = undefined;
        break;
      } catch (e) {
        error = e;
        if (attempt === 1) await new Promise((resolve) => setTimeout(resolve, 2000));
      }
    }
    if (error) {
      failed.push(name);
      console.error(`FAILED to drop ${name}: ${String(error?.message ?? error).replace(process.env.MSSQL_SA_PASSWORD ?? '\u0000', '***')}`);
    } else {
      console.log(`dropped ${name}`);
    }
  }
} finally {
  await pool.close();
}
if (failed.length > 0) {
  console.error(`LEAK: ${failed.length} database(s) were not dropped: ${failed.join(', ')}`);
  process.exit(1);
}
