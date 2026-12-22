import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { promisify } from 'util';
import zlib from 'zlib';

/**
 * Pre-generates .br/.gz siblings for the content-hashed, immutable files under dist/assets.
 * Without this, the server's `compression` middleware re-gzips these (up to multi-MB) chunks on
 * every cache-miss request even though the bytes never change for a given hashed filename — see
 * `createPrecompressedAssetsMiddleware` in src/server/app.ts, which serves these siblings directly.
 */
export const COMPRESSIBLE_EXTENSIONS = new Set(['.js', '.css', '.svg', '.json']);
export const MIN_SIZE_BYTES = 1024; // matches the `compression` middleware's threshold

export const GZIP_OPTIONS: zlib.ZlibOptions = { level: 6 };

export const GZIP_OPTIONS_FAST: zlib.ZlibOptions = { level: 6 };

export const brotliOptionsForSize = (byteLength: number): zlib.BrotliOptions => ({
  params: {
    [zlib.constants.BROTLI_PARAM_MODE]: zlib.constants.BROTLI_MODE_TEXT,
    [zlib.constants.BROTLI_PARAM_QUALITY]: 6,
    [zlib.constants.BROTLI_PARAM_SIZE_HINT]: byteLength,
  },
});

export const brotliOptionsFast = (byteLength: number): zlib.BrotliOptions => ({
  params: {
    [zlib.constants.BROTLI_PARAM_QUALITY]: 4,
    [zlib.constants.BROTLI_PARAM_SIZE_HINT]: byteLength,
  },
});

export function precompressFastRequested(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.APPENDO_PRECOMPRESS_FAST === '1';
}

export function gzipOptionsForBuild(env: NodeJS.ProcessEnv = process.env): zlib.ZlibOptions {
  return precompressFastRequested(env) ? GZIP_OPTIONS_FAST : GZIP_OPTIONS;
}

export function brotliOptionsForBuild(byteLength: number, env: NodeJS.ProcessEnv = process.env): zlib.BrotliOptions {
  return precompressFastRequested(env) ? brotliOptionsFast(byteLength) : brotliOptionsForSize(byteLength);
}

const gzipAsync = promisify(zlib.gzip);
const brotliCompressAsync = promisify(zlib.brotliCompress);

export type PrecompressResult = {
  compressedCount: number;
  totalRawBytes: number;
  totalBrBytes: number;
};

export function defaultPrecompressConcurrency(): number {
  const cpus = os.availableParallelism?.() ?? os.cpus().length;
  return Math.max(1, cpus);
}

export async function compressAssetBuffers(
  raw: Buffer,
  env: NodeJS.ProcessEnv = process.env,
): Promise<{ gz: Buffer; br: Buffer }> {
  const [gz, br] = await Promise.all([
    gzipAsync(raw, gzipOptionsForBuild(env)),
    brotliCompressAsync(raw, brotliOptionsForBuild(raw.byteLength, env)),
  ]);
  return { gz, br };
}

export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await fn(items[index] as T, index);
    }
  });
  await Promise.all(workers);
  return results;
}

const walk = async (dir: string): Promise<string[]> => {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...await walk(fullPath));
    } else if (COMPRESSIBLE_EXTENSIONS.has(path.extname(entry.name))) {
      files.push(fullPath);
    }
  }
  return files;
};

export async function precompressDistAssets(
  cwd: string = process.cwd(),
  concurrency: number = defaultPrecompressConcurrency(),
  env: NodeJS.ProcessEnv = process.env,
): Promise<PrecompressResult> {
  const assetsDir = path.join(cwd, 'dist', 'assets');
  try {
    await fs.access(assetsDir);
  } catch {
    console.log('[precompress] dist/assets not found, skipping (did `vite build` run?).');
    return { compressedCount: 0, totalRawBytes: 0, totalBrBytes: 0 };
  }

  const startedAt = Date.now();
  const files = await walk(assetsDir);
  const stats = await mapWithConcurrency(files, concurrency, async (filePath) => {
    const raw = await fs.readFile(filePath);
    if (raw.byteLength < MIN_SIZE_BYTES) {
      return null;
    }

    const { gz, br } = await compressAssetBuffers(raw, env);

    await Promise.all([
      fs.writeFile(`${filePath}.gz`, gz),
      fs.writeFile(`${filePath}.br`, br),
    ]);

    return { rawBytes: raw.byteLength, brBytes: br.byteLength };
  });

  let compressedCount = 0;
  let totalRawBytes = 0;
  let totalBrBytes = 0;
  for (const row of stats) {
    if (!row) continue;
    compressedCount += 1;
    totalRawBytes += row.rawBytes;
    totalBrBytes += row.brBytes;
  }

  const savedPct = totalRawBytes > 0 ? (100 * (1 - totalBrBytes / totalRawBytes)).toFixed(1) : '0';
  const fastNote = precompressFastRequested(env) ? ' fast mode' : '';
  const elapsedSec = ((Date.now() - startedAt) / 1000).toFixed(2);
  console.log(
    `[precompress]${fastNote} ${compressedCount} file(s) precompressed (.gz + .br) in ${elapsedSec}s. ${(totalRawBytes / 1e6).toFixed(2)}MB -> ${(totalBrBytes / 1e6).toFixed(2)}MB brotli (~${savedPct}% smaller).`,
  );

  return { compressedCount, totalRawBytes, totalBrBytes };
}

const main = async (): Promise<void> => {
  await precompressDistAssets();
};

const invokedAsCli = (): boolean => {
  const entry = process.argv[1];
  if (!entry) return false;
  return path.resolve(entry) === fileURLToPath(import.meta.url);
};

if (invokedAsCli()) {
  main().catch((error: unknown) => {
    console.error('[precompress] Failed:', error);
    process.exit(1);
  });
}