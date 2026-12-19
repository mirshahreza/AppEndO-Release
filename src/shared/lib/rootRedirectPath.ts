const DUMMY_ORIGIN = 'http://root-redirect.invalid';

/**
 * Same-origin path for a deploy-configured GET / redirect.
 * Rejects absolute URLs, protocol-relative paths, and header injection.
 * Returns null when the value is empty or not allowed.
 */
export function sanitizeSameOriginRootRedirect(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || !trimmed.startsWith('/') || trimmed.startsWith('//')) return null;
  if (trimmed.includes('\\') || /[\u0000-\u001F\u007F]/.test(trimmed)) return null;
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return null;
  if (/%0d|%0a/i.test(trimmed)) return null;

  let url: URL;
  try {
    url = new URL(trimmed, DUMMY_ORIGIN);
  } catch {
    return null;
  }
  if (url.origin !== DUMMY_ORIGIN || url.username || url.password) return null;

  const pathname = url.pathname;
  if (!pathname.startsWith('/') || pathname.startsWith('//') || pathname.includes('\\')) return null;

  let decoded = pathname;
  try {
    // decodeURI leaves %2F encoded, which would hide a protocol-relative path.
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (
    !decoded.startsWith('/')
    || decoded.startsWith('//')
    || decoded.includes('\\')
    || decoded.includes('://')
    || /[\u0000-\u001F\u007F]/.test(decoded)
  ) {
    return null;
  }
  if (pathname === '/' || decoded === '/') return null;

  const lower = decoded.toLowerCase();
  if (
    lower === '/api' || lower.startsWith('/api/')
    || lower === '/install' || lower.startsWith('/install/')
    || lower === '/assets' || lower.startsWith('/assets/')
    || lower === '/health' || lower.startsWith('/health/')
    || lower === '/login' || lower.startsWith('/login/')
  ) {
    return null;
  }

  if (/[\u0000-\u001F\u007F\\]/.test(url.search) || /[\u0000-\u001F\u007F\\]/.test(url.hash)) {
    return null;
  }

  return `${pathname}${url.search}${url.hash}`;
}

export function rootRedirectLoginLocation(target: string): string {
  return `/login?return=${encodeURIComponent(target)}`;
}
