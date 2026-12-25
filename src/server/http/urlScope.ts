/** The remote server may decode `%2f` and `%5c`, so `..%2f..` can climb where the URL parser sees one segment. */
const climbsWhenDecoded = (pathname: string): boolean => {
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return true;
  }
  return decoded.split(/[\\/]/).includes('..');
};

/**
 * Tells whether a target leaves the base address that a stored key belongs to: another origin, or a
 * path outside the base path. `/api/v10` is outside `/api/v1`. Null means it stays inside.
 */
export const findOutsideBaseUrl = (baseUrl: string, targetUrl: string): 'origin' | 'path' | null => {
  const base = new URL(baseUrl);
  const target = new URL(targetUrl);
  if (base.origin !== target.origin || target.username || target.password) return 'origin';
  const basePath = base.pathname.replace(/\/+$/, '');
  if (!basePath) return null;
  const inside = target.pathname === basePath || target.pathname.startsWith(`${basePath}/`);
  return inside && !climbsWhenDecoded(target.pathname) ? null : 'path';
};
