/**
 * node_path_for (appendo-server.sh) must never hand the db tasks a NODE_PATH-only node_modules: ESM imports in
 * the release ignore NODE_PATH. 0.0.56 db task vertical-db-objects failed with "Cannot find package" because
 * package-lock.json had changed and no slot matched it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const script = fs.readFileSync(path.resolve(__dirname, '../server/appendo-server.sh'), 'utf8').replace(/\r\n/g, '\n');
const body = (() => {
  const start = script.indexOf('node_path_for() {');
  expect(start).toBeGreaterThan(-1);
  return script.slice(start, script.indexOf('\n}\n', start));
})();

describe('appendo-server.sh node_path_for', () => {
  it('installs the release packages before falling back to a slot', () => {
    const ci = body.indexOf('npm ci --omit=dev');
    const fallback = body.indexOf('slots/${s:-a}/node_modules');
    expect(ci).toBeGreaterThan(-1);
    expect(fallback).toBeGreaterThan(ci);
  });
  it('links every node_modules it returns into the release (no NODE_PATH-only slot path)', () => {
    expect(body).not.toMatch(/echo "\$\{c\}"/);
    const returns = body.match(/echo "[^"]*"; return/g) ?? [];
    expect(returns.length).toBeGreaterThan(0);
    for (const r of returns) expect(r).toContain('$1/app/node_modules');
  });
});
