#!/usr/bin/env node
// One ci:local at a time on this machine.
//
// ci:local uses fixed ports (3017, 3018), writes settings.json in its folder and makes databases on one
// shared SQL Server, so two runs from different worktrees step on each other. This is a small lock file
// shared by every worktree (default: <parent of the repo>/.appendo-ci.lock, next to the worktree folders).
//
//   node scripts/ci/ci-local-lock.mjs acquire --stamp <14 digits> --pid <pid> [--wait-minutes 90]
//   node scripts/ci/ci-local-lock.mjs release --stamp <14 digits> --pid <pid>
//   node scripts/ci/ci-local-lock.mjs status
//
// The lock file holds JSON: { pid, stamp, root, host, acquiredAt }.
// - A lock whose pid is no longer running is stale and is taken over (a killed run never blocks the next).
// - A lock older than CI_LOCAL_LOCK_MAX_AGE_MINUTES (default 360) is also stale (pid reuse, hung run).
// - An empty or unreadable file is from the old, lock-less ci:local; it is not a holder (older than 10 s).
// - A run that started before this lock existed does not take it. It is not stopped or touched; the
//   database sweep protects it (see drop-ci-databases.mjs --sweep).
// - A waiting run polls every 5 s and gives up after --wait-minutes (default CI_LOCAL_LOCK_WAIT_MINUTES or 90).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const EMPTY_GRACE_MS = 10_000;
export const DEFAULT_MAX_AGE_MS = 6 * 60 * 60 * 1000;

export function defaultLockFile(env = process.env) {
  if (env.APPENDO_CI_LOCK) return env.APPENDO_CI_LOCK;
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  return path.join(path.dirname(root), '.appendo-ci.lock');
}

export function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === 'EPERM';
  }
}

/**
 * What the lock file says right now.
 * { state: 'none' } | { state: 'pending' } (just created, still empty) | { state: 'legacy', raw }
 * | { state: 'held', owner, raw, stale, reason }
 */
export function inspectLock(file, { now = Date.now(), maxAgeMs = DEFAULT_MAX_AGE_MS, alive = isPidAlive } = {}) {
  let raw;
  let stat;
  try {
    stat = fs.statSync(file);
    raw = fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return { state: 'none' };
    throw error;
  }
  let owner = null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && Number.isInteger(parsed.pid) && typeof parsed.stamp === 'string') owner = parsed;
  } catch {
    owner = null;
  }
  if (!owner) {
    return now - stat.mtimeMs < EMPTY_GRACE_MS ? { state: 'pending', raw } : { state: 'legacy', raw };
  }
  const sameHost = !owner.host || owner.host === os.hostname();
  const ageMs = now - Date.parse(owner.acquiredAt ?? '');
  if (Number.isFinite(ageMs) && ageMs > maxAgeMs) return { state: 'held', owner, raw, stale: true, reason: 'older than the maximum age' };
  if (sameHost && !alive(owner.pid)) return { state: 'held', owner, raw, stale: true, reason: `pid ${owner.pid} is not running` };
  return { state: 'held', owner, raw, stale: false, reason: 'holder is running' };
}

/** Move a stale or legacy lock out of the way. Only one of several waiters wins the rename. */
function takeOver(file, expectedRaw) {
  const moved = `${file}.stale.${process.pid}.${Date.now()}`;
  try {
    fs.renameSync(file, moved);
  } catch (error) {
    if (error?.code === 'ENOENT') return; // someone else took it over first
    throw error;
  }
  let movedRaw = null;
  try {
    movedRaw = fs.readFileSync(moved, 'utf8');
  } catch {
    // ignore
  }
  if (movedRaw !== null && movedRaw !== expectedRaw) {
    // A new holder wrote the lock between our check and the rename: put it back if the path is still free.
    try {
      fs.linkSync(moved, file);
    } catch {
      // ignore: a newer holder already exists
    }
  }
  try {
    fs.unlinkSync(moved);
  } catch {
    // ignore
  }
}

function createLock(file, owner) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  let fd;
  try {
    fd = fs.openSync(file, 'wx');
  } catch (error) {
    if (error?.code === 'EEXIST') return false;
    throw error;
  }
  try {
    fs.writeSync(fd, `${JSON.stringify(owner)}\n`);
  } finally {
    fs.closeSync(fd);
  }
  return true;
}

export function makeOwner({ pid, stamp, root = process.cwd(), now = Date.now() }) {
  return { pid, stamp, root, host: os.hostname(), acquiredAt: new Date(now).toISOString() };
}

/** One attempt. { acquired: true, tookOver? } or { acquired: false, holder?: owner, state }. */
export function tryAcquire(file, owner, options = {}) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const info = inspectLock(file, options);
    if (info.state === 'none') {
      if (createLock(file, owner)) return { acquired: true };
      continue;
    }
    if (info.state === 'pending') return { acquired: false, state: 'pending' };
    if (info.state === 'legacy') {
      takeOver(file, info.raw);
      continue;
    }
    if (info.owner.pid === owner.pid && info.owner.stamp === owner.stamp) return { acquired: true };
    if (!info.stale) return { acquired: false, state: 'held', holder: info.owner };
    takeOver(file, info.raw);
    if (createLock(file, owner)) return { acquired: true, tookOver: { owner: info.owner, reason: info.reason } };
  }
  return { acquired: false, state: 'busy' };
}

export async function acquireLock(file, owner, { waitMs = 90 * 60 * 1000, pollMs = 5000, log = () => {}, ...options } = {}) {
  const started = Date.now();
  let lastNote = 0;
  for (;;) {
    const result = tryAcquire(file, owner, options);
    if (result.acquired) return { ...result, waitedMs: Date.now() - started };
    const waited = Date.now() - started;
    if (waited >= waitMs) return { ...result, acquired: false, waitedMs: waited, timedOut: true };
    if (waited === 0 || Date.now() - lastNote >= 60_000) {
      lastNote = Date.now();
      const h = result.holder;
      log(h
        ? `ci:local is waiting: another run holds the lock (pid ${h.pid}, stamp ${h.stamp}, since ${h.acquiredAt}, ${h.root}).`
        : 'ci:local is waiting: the lock is being written by another run.');
    }
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }
}

/** Remove the lock only if this run owns it. */
export function releaseLock(file, { pid, stamp }) {
  let info;
  try {
    info = inspectLock(file);
  } catch {
    return false;
  }
  if (info.state !== 'held' || info.owner.pid !== pid || info.owner.stamp !== stamp) return false;
  try {
    fs.unlinkSync(file);
    return true;
  } catch {
    return false;
  }
}

/** Stamp of a live lock holder, or null. Used by the database sweep. */
export function liveHolderStamp(file = defaultLockFile(), options = {}) {
  try {
    const info = inspectLock(file, options);
    return info.state === 'held' && !info.stale ? info.owner.stamp : null;
  } catch {
    return null;
  }
}

function argValue(argv, name) {
  const index = argv.indexOf(name);
  return index >= 0 ? argv[index + 1] : undefined;
}

async function main(argv) {
  const [command, ...rest] = argv;
  const file = defaultLockFile();
  const maxAgeMs = Number(process.env.CI_LOCAL_LOCK_MAX_AGE_MINUTES || 360) * 60_000;
  if (command === 'status') {
    const info = inspectLock(file, { maxAgeMs });
    console.log(JSON.stringify({ file, ...info, raw: undefined }));
    return 0;
  }
  const stamp = argValue(rest, '--stamp') ?? '';
  const pid = Number(argValue(rest, '--pid'));
  if (!/^\d{14}$/.test(stamp) || !Number.isInteger(pid) || pid <= 0) {
    console.error('usage: ci-local-lock.mjs acquire|release --stamp <14 digits> --pid <pid> [--wait-minutes N] | status');
    return 2;
  }
  if (command === 'release') {
    releaseLock(file, { pid, stamp });
    return 0;
  }
  if (command === 'acquire') {
    const waitMinutes = Number(argValue(rest, '--wait-minutes') ?? process.env.CI_LOCAL_LOCK_WAIT_MINUTES ?? 90);
    const result = await acquireLock(file, makeOwner({ pid, stamp }), {
      waitMs: waitMinutes * 60_000,
      maxAgeMs,
      log: (line) => console.log(line),
    });
    if (!result.acquired) {
      console.error(`ci:local could not get the lock ${file} within ${waitMinutes} minutes.`);
      return 75;
    }
    if (result.tookOver) {
      console.log(`ci:local took over a stale lock (${result.tookOver.reason}; stamp ${result.tookOver.owner.stamp}).`);
    }
    if (result.waitedMs > 1000) console.log(`ci:local got the lock after ${Math.round(result.waitedMs / 1000)} s.`);
    return 0;
  }
  console.error('usage: ci-local-lock.mjs acquire|release|status');
  return 2;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main(process.argv.slice(2)).then((code) => process.exit(code), (error) => {
    console.error(String(error?.message ?? error));
    process.exit(1);
  });
}
