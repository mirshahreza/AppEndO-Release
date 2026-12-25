import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { STANDARD_BRAND_ICON_FILES, STANDARD_BRAND_RASTER_OUTPUTS } from '../../../config/brandIconPack';

/** Same image when both decode to the same size and RGBA pixels (PNG bytes may differ). */
export async function samePngPixels(left: Buffer, right: Buffer): Promise<boolean> {
  try {
    const [a, b] = await Promise.all([
      sharp(left).ensureAlpha().raw().toBuffer({ resolveWithObject: true }),
      sharp(right).ensureAlpha().raw().toBuffer({ resolveWithObject: true }),
    ]);
    return a.info.width === b.info.width && a.info.height === b.info.height && a.data.equals(b.data);
  } catch {
    return false;
  }
}

/** Write only when the file is missing or its pixels differ, so a re-run leaves files untouched. */
async function writePngIfChanged(outPath: string, png: Buffer): Promise<boolean> {
  if (fs.existsSync(outPath) && await samePngPixels(fs.readFileSync(outPath), png)) {
    return false;
  }
  fs.writeFileSync(outPath, png);
  return true;
}

/** Write standard `brand/` PNG sizes (+ favicon.ico copy) from a square-friendly source image. */
export async function rasterizeBrandIconPack(sourceAbsPath: string, brandDirAbs: string): Promise<void> {
  fs.mkdirSync(brandDirAbs, { recursive: true });
  const sourceBuffer = fs.readFileSync(sourceAbsPath);

  await Promise.all(
    STANDARD_BRAND_RASTER_OUTPUTS.map(async ({ file, size }) => {
      const png = await sharp(sourceBuffer, { failOn: 'error', limitInputPixels: 50_000_000 })
        .resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .png()
        .toBuffer();
      await writePngIfChanged(path.join(brandDirAbs, file), png);
    }),
  );

  const favicon32Path = path.join(brandDirAbs, STANDARD_BRAND_ICON_FILES.favicon32);
  const icoPath = path.join(brandDirAbs, STANDARD_BRAND_ICON_FILES.faviconIco);
  if (fs.existsSync(favicon32Path)) {
    const favicon = fs.readFileSync(favicon32Path);
    if (!fs.existsSync(icoPath) || !fs.readFileSync(icoPath).equals(favicon)) {
      fs.writeFileSync(icoPath, favicon);
    }
  }
}