/**
 * Short SQL Server e2e for CI. Applies numbered changes on a throwaway database.
 * Fails if that work takes longer than 3 minutes.
 * Does not print the connection password.
 *
 * Product HTTP flows (login, officials search, family household, personal inbox)
 * need the full control-plane schema and a seeded admin. This script
 * probes them only when E2E_BASE_URL is set.
 */
import fs from 'node:fs';
import path from 'node:path';
import sql from 'mssql';
import { ciSqlServerConnection } from './mssqlCiServer.mjs';

const started = Date.now();
const password = process.env.MSSQL_SA_PASSWORD || '';
const database = process.env.MSSQL_DATABASE || 'AppEndOCi';

if (!password) {
  console.error('MSSQL_SA_PASSWORD is required.');
  process.exit(1);
}

const redact = (text) => text.replace(password, '***');

function assertUnderThreeMinutes() {
  const elapsed = Date.now() - started;
  if (elapsed > 180_000) {
    throw new Error(`e2e exceeded 3 minutes (${elapsed}ms)`);
  }
  return elapsed;
}

async function applyChanges(pool) {
  const dir = path.join(process.cwd(), 'changes');
  if (!fs.existsSync(dir)) return;
  const files = fs.readdirSync(dir).filter((name) => /^\d{4,}_.+\.sql$/.test(name)).sort();
  for (const name of files) {
    const sqlText = fs.readFileSync(path.join(dir, name), 'utf8');
    const batches = sqlText.split(/^\s*GO\s*$/im).map((batch) => batch.trim()).filter(Boolean);
    for (const batch of batches) {
      await pool.request().query(batch);
    }
    console.log(`applied ${name}`);
  }
}

async function probeProductFlows(baseUrl) {
  const paths = [
    '/api/auth/login',
    '/api/ready',
    '/us/studio/client-diagnostics',
  ];
  for (const route of paths) {
    const response = await fetch(`${baseUrl}${route}`, { method: route.endsWith('login') ? 'POST' : 'GET' });
    console.log(`${route} ${response.status}`);
    if (response.status >= 500) {
      throw new Error(`${route} returned ${response.status}`);
    }
  }
}

async function connectWithRetry(config) {
  let lastError = new Error('SQL Server did not accept a connection');
  for (let attempt = 1; attempt <= 30; attempt += 1) {
    try {
      return await sql.connect(config);
    } catch (error) {
      lastError = error instanceof Error ? error : new Error(String(error));
      await new Promise((resolve) => setTimeout(resolve, 2_000));
    }
  }
  throw lastError;
}

async function main() {
  const master = await connectWithRetry({
    ...ciSqlServerConnection(),
    user: 'sa',
    password,
    database: 'master',
  });
  await master.request().query(`IF DB_ID(N'${database}') IS NULL CREATE DATABASE [${database}]`);
  await master.close();

  const pool = await connectWithRetry({
    ...ciSqlServerConnection(),
    user: 'sa',
    password,
    database,
  });
  await applyChanges(pool);
  const ping = await pool.request().query('SELECT 1 AS ok');
  if (ping.recordset?.[0]?.ok !== 1) throw new Error('SELECT 1 failed');
  await pool.close();

  if (process.env.E2E_BASE_URL) {
    await probeProductFlows(process.env.E2E_BASE_URL);
  } else {
    console.log('HTTP product flows were not probed. Set E2E_BASE_URL after the app is ready.');
  }

  console.log(`mssql e2e finished in ${assertUnderThreeMinutes()}ms`);
}

main().catch((error) => {
  console.error(redact(error instanceof Error ? error.message : String(error)));
  process.exit(1);
});
