import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, describe, expect, it } from 'vitest';
import { rasterizeBrandIconPack, samePngPixels } from '../brandIconPackRaster';

const tempDirs: string[] = [];
afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

const square = (color: { r: number; g: number; b: number }) => sharp({
  create: { width: 64, height: 64, channels: 4, background: { ...color, alpha: 1 } },
}).png().toBuffer();

describe('brand icon pack raster', () => {
  it('compares PNGs by pixels, not bytes', async () => {
    const red = await square({ r: 255, g: 0, b: 0 });
    const redAgain = await sharp(red).png({ compressionLevel: 0 }).toBuffer();
    expect(red.equals(redAgain)).toBe(false);
    expect(await samePngPixels(red, redAgain)).toBe(true);
    expect(await samePngPixels(red, await square({ r: 0, g: 0, b: 255 }))).toBe(false);
  });

  it('a second run writes no file', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-brand-raster-'));
    tempDirs.push(dir);
    const source = path.join(dir, 'logo.png');
    fs.writeFileSync(source, await square({ r: 10, g: 120, b: 200 }));
    const brand = path.join(dir, 'brand');
    await rasterizeBrandIconPack(source, brand);
    const before = new Map(fs.readdirSync(brand).map((name) => [name, fs.statSync(path.join(brand, name)).mtimeMs]));
    expect(before.size).toBeGreaterThan(0);
    await new Promise((resolve) => setTimeout(resolve, 30));
    await rasterizeBrandIconPack(source, brand);
    for (const [name, mtime] of before) {
      expect(fs.statSync(path.join(brand, name)).mtimeMs, name).toBe(mtime);
    }
  });
});