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
  // A portal root (e.g. /iq/<segment>) uses routePattern "" → pageKey dashboard, for any package portal (#163).
  if (parts.length === 2) {
    return true;
  }
  return false;
};
