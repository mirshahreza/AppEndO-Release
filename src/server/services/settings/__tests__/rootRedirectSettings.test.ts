import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { writeSettingsObject } from '../../../config/settingsFile';
import { HttpError } from '../../../errors/HttpError';
import { mergeNodeSettings } from '../settingsScope.service';

const tempDirs: string[] = [];
const previousRedirect = process.env.APPENDO_ROOT_REDIRECT;
const previousSecretsFile = process.env.APPENDO_DEPLOY_SECRETS_FILE;

beforeEach(() => {
  delete process.env.APPENDO_ROOT_REDIRECT;
  delete process.env.APPENDO_DEPLOY_SECRETS_FILE;
});

afterEach(() => {
  if (previousRedirect === undefined) delete process.env.APPENDO_ROOT_REDIRECT;
  else process.env.APPENDO_ROOT_REDIRECT = previousRedirect;
  if (previousSecretsFile === undefined) delete process.env.APPENDO_DEPLOY_SECRETS_FILE;
  else process.env.APPENDO_DEPLOY_SECRETS_FILE = previousSecretsFile;
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function settingsPath(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'node-root-redirect-'));
  tempDirs.push(root);
  const filePath = path.join(root, 'settings.json');
  writeSettingsObject(filePath, {
    runtime: {
      nodeEnv: 'test',
      nodeName: 'node-1',
      port: 3000,
      rootRedirect: '/iq/shop',
    },
  });
  return filePath;
}

describe('mergeNodeSettings rootRedirect', () => {
  it('stores a same-origin path and leaves it in place when other node fields are saved', () => {
    const filePath = settingsPath();
    const saved = mergeNodeSettings(filePath, { rootRedirect: '/us/studio' });
    expect(saved.rootRedirect).toBe('/us/studio');
    expect(saved.rootRedirectSource).toBe('settings');
    expect(saved.rootRedirectActive).toBe('/us/studio');

    const portOnly = mergeNodeSettings(filePath, { port: 3001 });
    expect(portOnly.rootRedirect).toBe('/us/studio');
    expect(portOnly.port).toBe(3001);
  });

  it('clears the saved path and rejects an open redirect', () => {
    const filePath = settingsPath();
    const cleared = mergeNodeSettings(filePath, { rootRedirect: '  ' });
    expect(cleared.rootRedirect).toBe('');
    expect(cleared.rootRedirectSource).toBe('unset');

    expect(() => mergeNodeSettings(filePath, { rootRedirect: 'https://evil.example' })).toThrow(HttpError);
    const stillClear = mergeNodeSettings(filePath, { nodeName: 'node-1' });
    expect(stillClear.rootRedirect).toBe('');
  });
});
