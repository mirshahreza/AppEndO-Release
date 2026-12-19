import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { LOCAL_NODE2_PORT, LOCAL_NODE2_SETTINGS_PATH } from './localSecondNodePaths';

if (!fs.existsSync(LOCAL_NODE2_SETTINGS_PATH)) {
  console.error('[dev:node2] Missing settings. Run: npm run dev:node2:provision');
  process.exit(1);
}

const child = spawn(process.execPath, ['--import', 'tsx', 'scripts/restart-dev.ts'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    PORT: String(LOCAL_NODE2_PORT),
    APPENDO_SETTINGS_PATH: path.resolve(LOCAL_NODE2_SETTINGS_PATH),
    APPENDO_INSTANCE: 'local-node2',
  },
});

child.on('exit', (code) => process.exit(code ?? 0));