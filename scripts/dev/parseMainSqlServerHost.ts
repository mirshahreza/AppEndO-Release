import fs from 'node:fs';
import path from 'node:path';

/** Read `MSSQL_HOST` or parse `settings.json` database.url (sqlserver://host;...). */
export function resolveLocalSqlServerHost(repoRoot = process.cwd()): string {
  const fromEnv = process.env.MSSQL_HOST?.trim();
  if (fromEnv) {
    return fromEnv;
  }
  const settingsPath = path.join(repoRoot, 'settings.json');
  if (!fs.existsSync(settingsPath)) {
    return 'localhost\\SQL2025';
  }
  try {
    const raw = JSON.parse(fs.readFileSync(settingsPath, 'utf8')) as {
      database?: { url?: string };
      dataSources?: Array<{ host?: string }>;
    };
    const url = String(raw.database?.url ?? '');
    const urlMatch = url.match(/^sqlserver:\/\/([^;]+)/i);
    if (urlMatch?.[1]) {
      return urlMatch[1].replaceAll('/', '\\');
    }
    const dsHost = raw.dataSources?.[0]?.host?.trim();
    if (dsHost) {
      return dsHost;
    }
  } catch {
    // fall through
  }
  return 'localhost\\SQL2025';
}