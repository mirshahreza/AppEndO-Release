import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { afterEach, describe, expect, it } from 'vitest';
import { writeSettingsObject } from '../../config/settingsFile';
import {
  clearRootRedirectCacheForTests,
  createRootRedirectMiddleware,
  readConfiguredRootRedirect,
  type ResolvedRootRedirect,
} from '../rootRedirect';

const tempDirs: string[] = [];

afterEach(() => {
  clearRootRedirectCacheForTests();
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function listen(app: express.Express): Promise<{ base: string; close: () => Promise<void> }> {
  const server = http.createServer(app);
  return new Promise((resolve, reject) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        reject(new Error('Test server did not bind a port.'));
        return;
      }
      resolve({
        base: `http://127.0.0.1:${address.port}`,
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}

function appWithRedirect(options: {
  resolved?: ResolvedRootRedirect;
  installComplete?: boolean;
  authenticated?: boolean;
}) {
  const app = express();
  app.use(createRootRedirectMiddleware({
    resolve: () => options.resolved ?? { target: '/iq/private-vertical', source: 'environment' },
    isInstallComplete: () => options.installComplete ?? true,
    isAuthenticated: () => options.authenticated ?? false,
  }));
  app.get('/api/health', (_req, res) => {
    res.status(200).json({ ok: true });
  });
  app.get('/api/ready', (_req, res) => {
    res.status(200).json({ ready: true });
  });
  app.get('/install', (_req, res) => {
    res.status(200).type('text/plain').send('install');
  });
  app.get('/assets/app.js', (_req, res) => {
    res.status(200).type('text/plain').send('asset');
  });
  app.get('/', (_req, res) => {
    res.status(200).type('text/plain').send('home');
  });
  app.post('/', (_req, res) => {
    res.status(200).type('text/plain').send('posted');
  });
  return app;
}

describe('createRootRedirectMiddleware', () => {
  it('sends anonymous GET / to login with the target as the return path', async () => {
    const server = await listen(appWithRedirect({ authenticated: false }));
    try {
      const response = await fetch(`${server.base}/`, { redirect: 'manual' });
      expect(response.status).toBe(302);
      expect(response.headers.get('location')).toBe('/login?return=%2Fiq%2Fprivate-vertical');
      expect(response.headers.get('cache-control')).toBe('no-store');
    } finally {
      await server.close();
    }
  });

  it('sends an authenticated GET / to the target', async () => {
    const server = await listen(appWithRedirect({ authenticated: true }));
    try {
      const response = await fetch(`${server.base}/?from=bookmark`, { redirect: 'manual' });
      expect(response.status).toBe(302);
      expect(response.headers.get('location')).toBe('/iq/private-vertical');
    } finally {
      await server.close();
    }
  });

  it('does not redirect /api, /install, assets, health, or POST /', async () => {
    const server = await listen(appWithRedirect({}));
    try {
      const health = await fetch(`${server.base}/api/health`, { redirect: 'manual' });
      const ready = await fetch(`${server.base}/api/ready`, { redirect: 'manual' });
      const install = await fetch(`${server.base}/install`, { redirect: 'manual' });
      const asset = await fetch(`${server.base}/assets/app.js`, { redirect: 'manual' });
      const posted = await fetch(`${server.base}/`, { method: 'POST', redirect: 'manual' });
      expect(health.status).toBe(200);
      expect(ready.status).toBe(200);
      expect(install.status).toBe(200);
      expect(await asset.text()).toBe('asset');
      expect(await posted.text()).toBe('posted');
      expect(health.headers.get('location')).toBeNull();
    } finally {
      await server.close();
    }
  });

  it('keeps the built-in home when the setting is unset, invalid, or install is still pending', async () => {
    const cases: Array<{ resolved: ResolvedRootRedirect; installComplete?: boolean }> = [
      { resolved: { target: null, source: 'unset' } },
      { resolved: { target: null, source: 'environment' } },
      { resolved: { target: '/iq/private-vertical', source: 'environment' }, installComplete: false },
    ];
    for (const item of cases) {
      const server = await listen(appWithRedirect({
        resolved: item.resolved,
        installComplete: item.installComplete,
      }));
      try {
        const response = await fetch(`${server.base}/`, { redirect: 'manual' });
        expect(response.status, JSON.stringify(item)).toBe(200);
        expect(await response.text()).toBe('home');
      } finally {
        await server.close();
      }
    }
  });
});

describe('readConfiguredRootRedirect', () => {
  it('prefers the environment, then the secrets file, then settings.json', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'root-redirect-'));
    tempDirs.push(root);
    const settingsPath = path.join(root, 'settings.json');
    const secretsPath = path.join(root, 'secrets.env');
    writeSettingsObject(settingsPath, {
      runtime: { rootRedirect: '/from/settings' },
    });
    fs.writeFileSync(secretsPath, 'APPENDO_ROOT_REDIRECT=/from/secrets\n', 'utf8');

    expect(readConfiguredRootRedirect({
      APPENDO_ROOT_REDIRECT: '/from/env',
      APPENDO_DEPLOY_SECRETS_FILE: secretsPath,
    }, settingsPath)).toEqual({ target: '/from/env', source: 'environment' });

    expect(readConfiguredRootRedirect({
      APPENDO_DEPLOY_SECRETS_FILE: secretsPath,
    }, settingsPath)).toEqual({ target: '/from/secrets', source: 'secrets-file' });

    expect(readConfiguredRootRedirect({}, settingsPath)).toEqual({
      target: '/from/settings',
      source: 'settings',
    });
  });

  it('does not fall through when the winning source is an open redirect', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'root-redirect-invalid-'));
    tempDirs.push(root);
    const settingsPath = path.join(root, 'settings.json');
    writeSettingsObject(settingsPath, {
      runtime: { rootRedirect: '/from/settings' },
    });
    const resolved = readConfiguredRootRedirect({
      APPENDO_ROOT_REDIRECT: 'https://evil.example/phish',
    }, settingsPath);
    expect(resolved).toEqual({ target: null, source: 'environment' });
  });

  it('reads rootRedirect from a JSON secrets file', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'root-redirect-json-'));
    tempDirs.push(root);
    const settingsPath = path.join(root, 'settings.json');
    const secretsPath = path.join(root, 'deploy.secrets.json');
    writeSettingsObject(settingsPath, { runtime: {} });
    fs.writeFileSync(secretsPath, `${JSON.stringify({
      rootRedirect: '/iq/private-vertical',
      database: { host: 'db.internal', password: 'secret' },
    })}\n`, 'utf8');
    expect(readConfiguredRootRedirect({
      APPENDO_DEPLOY_SECRETS_FILE: secretsPath,
    }, settingsPath)).toEqual({ target: '/iq/private-vertical', source: 'secrets-file' });
  });
});
