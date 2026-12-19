import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildAboutPayload, readAboutIdentity, sqlServerAboutProbe } from '../about.service';

const dirs: string[] = [];
const tmp = (): string => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-about-'));
  dirs.push(dir);
  return dir;
};

afterEach(() => {
  for (const dir of dirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('readAboutIdentity', () => {
  it('reads a release archive', () => {
    const dir = tmp();
    fs.writeFileSync(path.join(dir, 'appendo-artifact.json'), JSON.stringify({
      product: 'shop',
      version: '1.4.0',
      commit: 'bfdcd62aa111',
      packages: [{ id: 'shop', version: '2.0.1' }, { id: 'bad id', version: '1' }],
      secretPath: '/etc/x',
    }));
    expect(readAboutIdentity(dir, { APPENDO_SLOT: 'B', APPENDO_INSTANCE: 'shop-prod' })).toEqual({
      product: 'shop',
      version: '1.4.0',
      commit: 'bfdcd62aa111',
      instance: 'shop-prod',
      source: 'release',
      packages: [{ id: 'shop', version: '2.0.1' }],
      slot: 'b',
    });
  });

  it('reads a dev instance from the product file and package manifests', () => {
    const dir = tmp();
    fs.mkdirSync(path.join(dir, 'products'));
    fs.mkdirSync(path.join(dir, 'packages', 'shop'), { recursive: true });
    fs.mkdirSync(path.join(dir, '.appendo'));
    fs.writeFileSync(path.join(dir, 'products', 'shop.product.json'), JSON.stringify({ version: '0.3.0', packages: ['shop'] }));
    fs.writeFileSync(path.join(dir, 'packages', 'shop', 'package.appendo.json'), JSON.stringify({ version: '1.2.0' }));
    fs.writeFileSync(path.join(dir, '.appendo', 'instance.json'), JSON.stringify({ instance: 'shop-feat', product: 'shop' }));
    const about = readAboutIdentity(dir, {});
    expect(about).toMatchObject({
      product: 'shop',
      version: '0.3.0-dev',
      instance: 'shop-feat',
      source: 'dev',
      packages: [{ id: 'shop', version: '1.2.0' }],
      slot: null,
    });
  });
});

describe('buildAboutPayload', () => {
  it('adds the last migration and the worker lock holder', async () => {
    const dir = tmp();
    const about = await buildAboutPayload({
      cwd: dir,
      env: { APPENDO_PRODUCT: 'x' },
      workers: { leader: true, running: true },
      probe: { lastMigration: async () => '0006', workerLockHolder: async () => 'appendo:x-prod:app' },
    });
    expect(about.lastMigration).toBe('0006');
    expect(about.workers).toEqual({ leader: true, running: true, holder: 'appendo:x-prod:app' });
  });

  it('answers without the database when a probe fails or hangs', async () => {
    const about = await buildAboutPayload({
      cwd: tmp(),
      env: {},
      probe: { lastMigration: async () => { throw new Error('down'); }, workerLockHolder: () => new Promise(() => undefined) },
    });
    expect(about.lastMigration).toBeNull();
    expect(about.workers.holder).toBeNull();
  }, 10_000);
});

describe('sqlServerAboutProbe', () => {
  it('only reads', async () => {
    const seen: string[] = [];
    const probe = sqlServerAboutProbe(async <T>(sql: string) => {
      seen.push(sql);
      return [{ id: '0006', name: 'appendo:a:app' }] as T[];
    });
    expect(await probe.lastMigration()).toBe('0006');
    expect(await probe.workerLockHolder()).toBe('appendo:a:app');
    for (const sql of seen) expect(sql).not.toMatch(/\b(insert|update|delete|alter|create|drop|exec)\b/i);
  });
});
