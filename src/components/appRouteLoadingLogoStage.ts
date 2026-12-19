import { APPENDO_BRAND_WORDMARK_ASPECT } from '../config/appendoBrandAssets';

/** AppEnd wordmark aspect (mask SVG). */
const APPENDO_LOADING_LOGO_ASPECT = APPENDO_BRAND_WORDMARK_ASPECT;

export type LoadingLogoStageShape = 'appendo' | 'square' | 'wide';

function isAppEndOBrandMarkAsset(path: string): boolean {
  if (path.includes('wordmark')) {
    return false;
  }
  return (
    path.includes('appendo-mark')
    || path.includes('icon-mark')
    || path.includes('mark-currentcolor')
  );
}

export function classifyLoadingLogoShape(logoSrc: string | undefined): LoadingLogoStageShape {
  if (!logoSrc?.trim()) {
    return 'wide';
  }
  const path = logoSrc.split('?')[0].toLowerCase();
  if (path.includes('/mark-blue') || path.includes('/mark-white')) {
    return 'square';
  }
  if (path.includes('/assets/private-vertical/') && path.includes('/mark-')) {
    return 'square';
  }
  if (path.includes('/assets/appendo/brand/')) {
    if (path.includes('wordmark')) {
      return 'appendo';
    }
    return isAppEndOBrandMarkAsset(path) ? 'square' : 'wide';
  }
  return 'wide';
}

export function loadingLogoStageClassName(
  shape: LoadingLogoStageShape,
  prefix: 'app-route-loading' | 'app-boot' = 'app-route-loading',
): string {
  const base = prefix === 'app-boot' ? 'app-boot-logo-stage' : 'app-route-loading__logo-stage';
  return `${base} ${base}--${shape}`;
}
