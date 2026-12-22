import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import {
  brotliOptionsForSize,
  compressAssetBuffers,
  GZIP_OPTIONS,
  MIN_SIZE_BYTES,
  precompressDistAssets,
} from '../../precompress-dist-assets';

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs) fs.rmSync(dir, { recursive: true, force: true });
  tempDirs.length = 0;
});

describe('precompress-dist-assets', () => {
  it('matches sync zlib bytes for gzip and brotli', async () => {
    const raw = Buffer.alloc(MIN_SIZE_BYTES + 64, 0x5a);
    const { gz, br } = await compressAssetBuffers(raw, {});
    const gzSync = zlib.gzipSync(raw, GZIP_OPTIONS);
    const brSync = zlib.brotliCompressSync(raw, brotliOptionsForSize(raw.byteLength));
    expect(gz.equals(gzSync)).toBe(true);
    expect(br.equals(brSync)).toBe(true);
  });

  it('uses brotli quality 6 and gzip level 6 by default for fast high-ratio precompression', () => {
    const opts = brotliOptionsForSize(4096);
    expect(opts.params?.[zlib.constants.BROTLI_PARAM_QUALITY]).toBe(6);
    expect(opts.params?.[zlib.constants.BROTLI_PARAM_MODE]).toBe(zlib.constants.BROTLI_MODE_TEXT);
    expect(GZIP_OPTIONS.level).toBe(6);
  });

  it('writes .gz/.br siblings only for assets above the size threshold', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'precompress-'));
    tempDirs.push(root);
    const assets = path.join(root, 'dist', 'assets');
    fs.mkdirSync(assets, { recursive: true });
    fs.writeFileSync(path.join(assets, 'small.js'), 'x'.repeat(100));
    fs.writeFileSync(path.join(assets, 'large.js'), 'y'.repeat(MIN_SIZE_BYTES + 10));

    const stats = await precompressDistAssets(root, 2);
    expect(stats.compressedCount).toBe(1);
    expect(fs.existsSync(path.join(assets, 'large.js.gz'))).toBe(true);
    expect(fs.existsSync(path.join(assets, 'large.js.br'))).toBe(true);
    expect(fs.existsSync(path.join(assets, 'small.js.gz'))).toBe(false);
  });
});
