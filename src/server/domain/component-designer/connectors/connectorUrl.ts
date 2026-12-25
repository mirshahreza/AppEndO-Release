import { HttpError } from '../../../errors/HttpError';
import { findOutsideBaseUrl } from '../../../http/urlScope';

/** Joins a path to the connector's base address. The connector's key goes with the request, so the result stays under it. */
export const joinConnectorUrl = (baseUrl: string, path: string): URL => {
  const base = baseUrl.trim().replace(/\/+$/, '');
  const suffix = path.trim();
  if (/^([a-z][a-z0-9+.-]*:)?\/\//i.test(suffix) || suffix.includes('\\')) {
    throw new HttpError(400, 'The connector path must be a path under its base URL, not another address.');
  }
  const target = suffix ? `${base}/${suffix.replace(/^\//, '')}` : base;
  let outside: 'origin' | 'path' | null;
  try {
    outside = findOutsideBaseUrl(base, target);
  } catch {
    throw new HttpError(400, 'The connector address is not valid.');
  }
  if (outside) {
    throw new HttpError(400, 'The connector path must stay under its base URL.');
  }
  return new URL(target);
};
