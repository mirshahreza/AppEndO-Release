/**
 * Home dashboard routes only. Package lists such as `/iq/<portal>/members-all` are not included.
 */
export const isDashboardHomePathname = (pathname: string): boolean => {
  const parts = pathname.split('/').filter(Boolean);
  const last = parts[parts.length - 1] ?? '';
  if (last === 'dashboard' || last === 'home') {
    return true;
  }
  if (last === 'studio') {
    return true;
  }
  // appendo-package:private-vertical:start
  // Package portal root (e.g. /iq/private-vertical) uses routePattern "" → pageKey dashboard.
  if (last === 'private-vertical' && parts.length === 2) {
    return true;
  }
  // appendo-package:private-vertical:end
  return false;
};
