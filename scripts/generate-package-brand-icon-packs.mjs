#!/usr/bin/env node
/**
 * Rasterize shipped package brand icon packs under public/assets/{package}/brand/.
 * Run after updating the source mark (e.g. private-vertical mark-blue.png).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

const STANDARD_BRAND_RASTER_OUTPUTS = [
  { file: 'favicon-32.png', size: 32 },
  { file: 'pwa-64x64.png', size: 64 },
  { file: 'pwa-192x192.png', size: 192 },
  { file: 'apple-touch-icon-180x180.png', size: 180 },
  { file: 'pwa-512x512.png', size: 512 },
  { file: 'maskable-icon-512x512.png', size: 512 },
];

const PACKAGES = [
  {
    id: 'private-vertical',
    source: 'public/assets/private-vertical/mark-blue.png',
    outDir: 'public/assets/private-vertical/brand',
  },
];

async function rasterizePack(sourceAbs, brandDirAbs) {
  fs.mkdirSync(brandDirAbs, { recursive: true });
  const sourceBuffer = fs.readFileSync(sourceAbs);

  for (const { file, size } of STANDARD_BRAND_RASTER_OUTPUTS) {
    const outPath = path.join(brandDirAbs, file);
    await sharp(sourceBuffer, { failOn: 'error' })
      .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toFile(outPath);
  }

  const favicon32 = path.join(brandDirAbs, 'favicon-32.png');
  const ico = path.join(brandDirAbs, 'favicon.ico');
  fs.copyFileSync(favicon32, ico);
}

async function main() {
  for (const pack of PACKAGES) {
    const sourceAbs = path.join(repoRoot, pack.source);
    const brandDirAbs = path.join(repoRoot, pack.outDir);
    if (!fs.existsSync(sourceAbs)) {
      console.warn(`[brand:packages] Skip ${pack.id}: missing ${pack.source}`);
      continue;
    }
    await rasterizePack(sourceAbs, brandDirAbs);
    console.log(`[brand:packages] Wrote ${pack.outDir} from ${pack.source}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});