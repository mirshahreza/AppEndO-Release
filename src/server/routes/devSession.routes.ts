import { execFileSync } from 'node:child_process';
import path from 'node:path';
import type { Express } from 'express';

type DevSessionInfo = {
  repo: string;
  branch: string;
  port: number;
};

function readDevSession(env: NodeJS.ProcessEnv = process.env): DevSessionInfo {
  const port = Number(env.PORT || 3000);
  let branch = 'unknown';
  let repo = 'appendo';
  try {
    branch = execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { encoding: 'utf8' }).trim() || branch;
    const top = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
    if (top) repo = path.basename(top);
  } catch {
    // A dev machine without git still gets the port.
  }
  return { repo, branch, port: Number.isFinite(port) ? port : 3000 };
}

export function mountDevSessionRoute(app: Express, env: NodeJS.ProcessEnv = process.env): void {
  if (env.NODE_ENV === 'production' || env.APPENDO_DEPLOY_COPY_ONLY === '1') return;
  app.get('/api/dev-session', (_req, res) => {
    res.json({ success: true, ...readDevSession(env) });
  });
}
