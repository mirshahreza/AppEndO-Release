/** #327 L10 — the request path for a log line: no query string, and no path segment that is a secret. */

const MASK = '[REDACTED]';
/** The segment after these is a token: anyone who has it can use the route. */
const TOKEN_ROUTE = /(\/api\/(?:workflow-hooks|component-designer\/preview\/staging)\/)[^/]+/i;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Long and random, like the tokens in the webhook paths of packages; ids and names are not. */
const looksLikeToken = (segment: string): boolean => {
  if (segment.length < 24 || UUID.test(segment)) return false;
  if (/^eyJ[\w-]+\./.test(segment) || /^[0-9a-f]+$/i.test(segment)) return true;
  return /^[\w-]+$/.test(segment) && /\d/.test(segment) && /[a-z]/.test(segment) && /[A-Z]/.test(segment);
};

export const requestLogPath = (url: string): string => (
  (url.split('?')[0] || '/')
    .replace(TOKEN_ROUTE, `$1${MASK}`)
    .split('/')
    .map((segment) => (looksLikeToken(segment) ? MASK : segment))
    .join('/')
);
