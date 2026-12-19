import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  acquireLock,
  inspectLock,
  liveHolderStamp,
  makeOwner,
  releaseLock,
  tryAcquire,
} from '../ci-local-lock.mjs';

let dir: string;
let file: string;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-local-lock-'));
  file = path.join(dir, '.appendo-ci.lock');
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

const owner = (pid: number, stamp: string) => makeOwner({ pid, stamp, root: 'C:/x' });
const aliveOnly = (...pids: number[]) => (pid: number) => pids.includes(pid);

describe('ci:local lock', () => {
  it('creates the lock and writes pid and stamp', () => {
    const result = tryAcquire(file, owner(101, '20261207000001'), { alive: aliveOnly(101) });
    expect(result.acquired).toBe(true);
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    expect(saved).toMatchObject({ pid: 101, stamp: '20261207000001' });
  });

  it('does not give the lock away while the holder is alive', () => {
    tryAcquire(file, owner(101, '20261207000001'), { alive: aliveOnly(101, 202) });
    const second = tryAcquire(file, owner(202, '20261207000002'), { alive: aliveOnly(101, 202) });
    expect(second.acquired).toBe(false);
    expect(second).toMatchObject({ state: 'held', holder: { pid: 101, stamp: '20261207000001' } });
    expect(liveHolderStamp(file, { alive: aliveOnly(101) })).toBe('20261207000001');
  });

  it('takes over a lock whose pid is dead', () => {
    tryAcquire(file, owner(101, '20261207000001'), { alive: aliveOnly(101) });
    const second = tryAcquire(file, owner(202, '20261207000002'), { alive: aliveOnly(202) });
    expect(second.acquired).toBe(true);
    expect(second).toMatchObject({ tookOver: { reason: 'pid 101 is not running' } });
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).pid).toBe(202);
    expect(liveHolderStamp(file, { alive: aliveOnly(202) })).toBe('20261207000002');
  });

  it('takes over a lock older than the maximum age even if the pid is reused', () => {
    const old = makeOwner({ pid: 101, stamp: '20261207000001', now: Date.now() - 7 * 3_600_000 });
    fs.writeFileSync(file, JSON.stringify(old));
    const info = inspectLock(file, { alive: () => true });
    expect(info).toMatchObject({ state: 'held', stale: true });
    expect(tryAcquire(file, owner(202, '20261207000002'), { alive: aliveOnly(101, 202) }).acquired).toBe(true);
  });

  it('treats the old empty lock file of the lock-less ci:local as free', () => {
    fs.writeFileSync(file, '');
    const past = new Date(Date.now() - 60_000);
    fs.utimesSync(file, past, past);
    expect(inspectLock(file).state).toBe('legacy');
    expect(tryAcquire(file, owner(202, '20261207000002'), { alive: aliveOnly(202) }).acquired).toBe(true);
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).pid).toBe(202);
  });

  it('waits for a lock that another run is still writing', () => {
    fs.writeFileSync(file, '');
    expect(inspectLock(file).state).toBe('pending');
    expect(tryAcquire(file, owner(202, '20261207000002')).acquired).toBe(false);
  });

  it('release removes only the lock of the same pid and stamp', () => {
    tryAcquire(file, owner(101, '20261207000001'), { alive: aliveOnly(101) });
    expect(releaseLock(file, { pid: 202, stamp: '20261207000001' })).toBe(false);
    expect(releaseLock(file, { pid: 101, stamp: '20261207000009' })).toBe(false);
    expect(fs.existsSync(file)).toBe(true);
    expect(releaseLock(file, { pid: 101, stamp: '20261207000001' })).toBe(true);
    expect(fs.existsSync(file)).toBe(false);
  });

  it('a waiting run gets the lock when the holder releases, and gives up after the wait time', async () => {
    tryAcquire(file, owner(101, '20261207000001'), { alive: aliveOnly(101, 202) });
    const notes: string[] = [];
    const waiting = acquireLock(file, owner(202, '20261207000002'), {
      waitMs: 5000, pollMs: 20, alive: aliveOnly(101, 202), log: (line: string) => notes.push(line),
    });
    setTimeout(() => releaseLock(file, { pid: 101, stamp: '20261207000001' }), 100);
    const got = await waiting;
    expect(got.acquired).toBe(true);
    expect(notes[0]).toContain('pid 101');

    const timedOut = await acquireLock(file, owner(303, '20261207000003'), {
      waitMs: 80, pollMs: 20, alive: aliveOnly(202, 303),
    });
    expect(timedOut).toMatchObject({ acquired: false, timedOut: true });
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).pid).toBe(202);
  });
});
