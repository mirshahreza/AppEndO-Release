import type { NextFunction, Request, Response } from 'express';
import { getRequestPathname } from '../utils/requestPaths';

const DASHBOARD_QUERY_PREFIX = 'dc_';

/** private-vertical member list URLs must not carry Studio Insights dashboard query state. */
const MEMBERS_ALL_PATH = /\/members-all\/?$/;

/**
 * Old bookmarks mixed `members-all` with `dc_tab` / `dc_f_*` (Insights canvas).
 * Strip them server-side so every client gets a clean URL before the SPA boots.
 */
export const stripSpaBookmarkQueryParamsMiddleware = (
  req: Request,
  res: Response,
  next: NextFunction,
): void => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    next();
    return;
  }

  const pathname = getRequestPathname(req);
  if (!MEMBERS_ALL_PATH.test(pathname)) {
    next();
    return;
  }

  const raw = req.originalUrl || req.url || '';
  const qIndex = raw.indexOf('?');
  if (qIndex < 0) {
    next();
    return;
  }

  const params = new URLSearchParams(raw.slice(qIndex + 1));
  let changed = false;
  for (const key of [...params.keys()]) {
    if (key.startsWith(DASHBOARD_QUERY_PREFIX)) {
      params.delete(key);
      changed = true;
    }
  }

  if (!changed) {
    next();
    return;
  }

  const query = params.toString();
  res.redirect(302, query ? `${pathname}?${query}` : pathname);
};