import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { assertInstalledIntegrity, verifyPlatformTarball } from '../../platform-package/bin/platform-update.mjs';

const bytes = Buffer.from('platform tarball');
const sha256 = crypto.createHash('sha256').update(bytes).digest('hex');
const integrity = `sha512-${crypto.createHash('sha512').update(bytes).digest('base64')}`;

const fetchOf = (body: string, file = bytes) => (async (url: string) => (
  String(url).startsWith('https://api.github.com/') ? new Response(JSON.stringify({ body })) : new Response(new Uint8Array(file))
)) as unknown as typeof fetch;

describe('update-platform checks the file', () => {
  it('accepts the file the release names', async () => {
    expect(await verifyPlatformTarball('1.2.3', { fetchImpl: fetchOf(`Prebuilt\n\nsource:abc\nsha256:${sha256}\n`) })).toBe(integrity);
  });

  it('refuses another file', async () => {
    await expect(verifyPlatformTarball('1.2.3', { fetchImpl: fetchOf(`sha256:${sha256}\n`, Buffer.from('other')) })).rejects.toThrow(/sha256 differs/);
  });

  it('warns when the release names no sha256', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(await verifyPlatformTarball('1.2.3', { fetchImpl: fetchOf('notes') })).toBeNull();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('WARNING'));
    warn.mockRestore();
  });

  it('compares what npm installed with the checked file', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-integrity-'));
    const lock = (value: string) => fs.writeFileSync(path.join(dir, 'package-lock.json'), JSON.stringify({ packages: { 'node_modules/@appendo/platform': { integrity: value } } }));
    lock(integrity);
    expect(() => assertInstalledIntegrity(dir, integrity)).not.toThrow();
    lock('sha512-other');
    expect(() => assertInstalledIntegrity(dir, integrity)).toThrow(/different platform file/);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
