import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const IDENTITY_KEYS = ['release', 'verticalProductPackage', 'appendoStandards', 'buildDate', 'commit'];

/** True only for a real /api/ready body. /api/health ({ status: "ok" }) is rejected. */
export function readyBodyIsHealthy(body) {
  if (!body || body.status !== 'ready' || !body.identity || typeof body.identity !== 'object') {
    return false;
  }
  for (const key of IDENTITY_KEYS) {
    const value = body.identity[key];
    if (typeof value !== 'string' || value.trim() === '') return false;
  }
  return true;
}

function isDirectRun() {
  const entry = process.argv[1];
  if (!entry) return false;
  return path.resolve(entry) === path.resolve(fileURLToPath(import.meta.url));
}

if (isDirectRun()) {
  const raw = fs.readFileSync(0, 'utf8');
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    process.exit(1);
  }
  process.exit(readyBodyIsHealthy(body) ? 0 : 1);
}
