#!/usr/bin/env node
'use strict';
// Issue #280 (A16): since #270 the product Edge models only find the data source with the id "ds_default_local".
// Before a release goes live, rename ONLY the id of the data source that has isDefault:true to that id.
// Idempotent. Every other field and every other entry stays as it is. A timestamped backup of settings.json is kept
// before it is changed. Fails loudly (exit 1) when it cannot be done safely. Never touches a database.
//   node default-data-source.cjs <settings.json> [backup dir]
const fs = require('node:fs');
const path = require('node:path');

const TARGET_ID = 'ds_default_local';

function stamp(date) {
  return date.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
}

/** @returns {{ status: 'missing'|'no-data-sources'|'ok'|'renamed', from?: string, backup?: string }} */
function normalizeDefaultDataSource(settingsPath, options = {}) {
  const log = options.log || (() => undefined);
  const now = options.now || new Date();
  if (!fs.existsSync(settingsPath)) {
    log(`${settingsPath} does not exist yet; nothing to do`);
    return { status: 'missing' };
  }
  const real = fs.realpathSync(settingsPath);
  const raw = fs.readFileSync(real, 'utf8');
  let settings;
  try {
    settings = JSON.parse(raw.replace(/^\uFEFF/, ''));
  } catch (error) {
    throw new Error(`${real} is not valid JSON: ${error.message}`);
  }
  const sources = settings && settings.dataSources;
  if (!Array.isArray(sources) || sources.length === 0) {
    log('settings has no dataSources yet; nothing to do');
    return { status: 'no-data-sources' };
  }
  const defaults = sources.filter((s) => s && s.isDefault === true);
  if (defaults.length === 0) throw new Error(`no data source has isDefault:true in ${real}; set one (id ${TARGET_ID}) before releasing`);
  if (defaults.length > 1) throw new Error(`${defaults.length} data sources have isDefault:true in ${real}; only one may`);
  const def = defaults[0];
  if (def.id === TARGET_ID) {
    log(`default data source id is already ${TARGET_ID}`);
    return { status: 'ok' };
  }
  const clash = sources.find((s) => s !== def && s && s.id === TARGET_ID);
  if (clash) throw new Error(`another data source already uses the id ${TARGET_ID} (name "${clash.name || ''}") in ${real}; resolve it by hand`);
  const backupDir = options.backupDir || path.dirname(real);
  fs.mkdirSync(backupDir, { recursive: true });
  const backup = path.join(backupDir, `${path.basename(real)}.${stamp(now)}.bak`);
  fs.copyFileSync(real, backup);
  try { fs.chmodSync(backup, fs.statSync(real).mode & 0o777); } catch { /* best effort */ }
  const from = String(def.id);
  def.id = TARGET_ID;
  const indent = /^\{\r?\n(\s+)"/.exec(raw);
  const next = `${JSON.stringify(settings, null, indent ? indent[1] : 2)}${raw.endsWith('\n') ? '\n' : ''}`;
  const tmp = `${real}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, next, { mode: fs.statSync(real).mode & 0o777 });
  fs.renameSync(tmp, real);
  log(`default data source id "${from}" renamed to ${TARGET_ID} (backup: ${backup})`);
  return { status: 'renamed', from, backup };
}

module.exports = { normalizeDefaultDataSource, TARGET_ID };

if (require.main === module) {
  const [settingsPath, backupDir] = process.argv.slice(2);
  if (!settingsPath) {
    console.error('usage: default-data-source.cjs <settings.json> [backup dir]');
    process.exit(2);
  }
  try {
    normalizeDefaultDataSource(settingsPath, { backupDir, log: (m) => console.error(`[default-data-source] ${m}`) });
  } catch (error) {
    console.error(`[default-data-source] ERROR: ${error.message}`);
    process.exit(1);
  }
}