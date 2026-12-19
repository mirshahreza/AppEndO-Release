/** Shared favicon / PWA raster names under any `…/brand/` folder (workspace portals + shipped packages). */

export const STANDARD_BRAND_ICON_FILES = {
  favicon32: 'favicon-32.png',
  faviconIco: 'favicon.ico',
  icon64: 'pwa-64x64.png',
  icon192: 'pwa-192x192.png',
  icon512: 'pwa-512x512.png',
  maskable512: 'maskable-icon-512x512.png',
  appleTouch180: 'apple-touch-icon-180x180.png',
} as const;

type StandardBrandIconPackUrls = Record<keyof typeof STANDARD_BRAND_ICON_FILES, string>;

export function brandIconPackUrlsFromRoot(assetRoot: string): StandardBrandIconPackUrls {
  const base = assetRoot.trim().replace(/\/+$/, '');
  return {
    favicon32: `${base}/${STANDARD_BRAND_ICON_FILES.favicon32}`,
    faviconIco: `${base}/${STANDARD_BRAND_ICON_FILES.faviconIco}`,
    icon64: `${base}/${STANDARD_BRAND_ICON_FILES.icon64}`,
    icon192: `${base}/${STANDARD_BRAND_ICON_FILES.icon192}`,
    icon512: `${base}/${STANDARD_BRAND_ICON_FILES.icon512}`,
    maskable512: `${base}/${STANDARD_BRAND_ICON_FILES.maskable512}`,
    appleTouch180: `${base}/${STANDARD_BRAND_ICON_FILES.appleTouch180}`,
  };
}

export const STANDARD_BRAND_RASTER_OUTPUTS: Array<{ file: string; size: number }> = [
  { file: STANDARD_BRAND_ICON_FILES.favicon32, size: 32 },
  { file: STANDARD_BRAND_ICON_FILES.icon64, size: 64 },
  { file: STANDARD_BRAND_ICON_FILES.icon192, size: 192 },
  { file: STANDARD_BRAND_ICON_FILES.appleTouch180, size: 180 },
  { file: STANDARD_BRAND_ICON_FILES.icon512, size: 512 },
  { file: STANDARD_BRAND_ICON_FILES.maskable512, size: 512 },
];