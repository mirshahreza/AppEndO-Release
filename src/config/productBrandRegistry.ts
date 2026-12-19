import { brandIconPackUrlsFromRoot } from './brandIconPack';

/**
 * Per-product browser branding (tab icon, touch icon, PWA manifest, default tab title).
 *
 * A product that ships its own logo adds one entry here and drops the standard icon pack under
 * `public/assets/<product>/brand/` (names in `STANDARD_BRAND_ICON_FILES`). The server rewrites the
 * SPA `index.html` head and the web manifest for that product's routes, and the client keeps the
 * same icons after boot. Platform pages keep the AppEndO icons.
 */
export type ProductBrand = {
  id: string;
  /** Route segment that marks the product: `/<culture>/<segment>/…` or `/<segment>/…`. */
  routeSegment: string;
  /** Public folder with the standard icon pack. */
  assetRoot: string;
  /** Default tab title and PWA name until the portal sets its own. */
  documentTitle: string;
};

export const PRODUCT_BRANDS: readonly ProductBrand[] = [
  {
    id: 'private-vertical',
    routeSegment: 'private-vertical',
    assetRoot: '/assets/private-vertical/brand',
    documentTitle: 'Private vertical',
  },
];

export function findProductBrandBySegment(segment: string | null | undefined): ProductBrand | null {
  const key = (segment ?? '').trim().toLowerCase();
  if (!key) {
    return null;
  }
  return PRODUCT_BRANDS.find((brand) => brand.routeSegment === key) ?? null;
}

export function findProductBrandById(id: string | null | undefined): ProductBrand | null {
  const key = (id ?? '').trim().toLowerCase();
  return PRODUCT_BRANDS.find((brand) => brand.id === key) ?? null;
}

export function findProductBrandForPathname(pathname: string): ProductBrand | null {
  const parts = pathname.split('?')[0]!.split('/').filter(Boolean);
  for (const part of parts.slice(0, 2)) {
    const brand = findProductBrandBySegment(part);
    if (brand) {
      return brand;
    }
  }
  return null;
}

export function productBrandManifestHref(brand: ProductBrand): string {
  return `/manifest.webmanifest?product=${encodeURIComponent(brand.id)}`;
}

const ICON_LINK_PATTERN = /<link\s+[^>]*rel=["'](?:icon|apple-touch-icon)["'][^>]*>\s*/gi;
const MANIFEST_LINK_PATTERN = /(<link\s+[^>]*rel=["']manifest["'][^>]*href=["'])[^"']*(["'][^>]*>)/i;

/** Swap the platform icons, manifest and default title in the SPA shell for the product's own. */
export function rewriteIndexHtmlForProductBrand(html: string, brand: ProductBrand): string {
  const pack = brandIconPackUrlsFromRoot(brand.assetRoot);
  const links = [
    `<link rel="icon" href="${pack.faviconIco}" sizes="16x16 32x32 48x48" />`,
    `<link rel="icon" href="${pack.favicon32}" sizes="32x32" type="image/png" />`,
    `<link rel="apple-touch-icon" href="${pack.appleTouch180}" />`,
  ].join('\n    ');
  let next = html.replace(ICON_LINK_PATTERN, '');
  next = next.replace(/<head([^>]*)>/i, (match) => `${match}\n    ${links}`);
  next = next.replace(MANIFEST_LINK_PATTERN, (_m, start: string, end: string) => `${start}${productBrandManifestHref(brand)}${end}`);
  next = next.replace(/<title>\s*AppEndO\s*<\/title>/i, `<title>${brand.documentTitle}</title>`);
  return next;
}

type ManifestLike = {
  name: string;
  short_name: string;
  icons: Array<{ src: string; sizes: string; type: string; purpose?: string }>;
};

/** Product-branded copy of the platform web manifest (name + icons). */
export function applyProductBrandToManifest<T extends ManifestLike>(manifest: T, brand: ProductBrand): T {
  const pack = brandIconPackUrlsFromRoot(brand.assetRoot);
  return {
    ...manifest,
    name: brand.documentTitle,
    short_name: brand.documentTitle,
    icons: [
      { src: pack.icon64, sizes: '64x64', type: 'image/png' },
      { src: pack.icon192, sizes: '192x192', type: 'image/png' },
      { src: pack.icon512, sizes: '512x512', type: 'image/png' },
      { src: pack.maskable512, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
