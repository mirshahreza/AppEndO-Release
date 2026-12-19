/**
 * #321 — `/api/users/:id`, `/api/users/{id}` and `/api/users/:userId/` all become `/api/users/:`.
 * A parameter pattern such as `:id([^/]+)` is dropped first: it may itself contain a `/`.
 */
export const normalizeRouteShape = (path: string): string => {
  const trimmed = path.trim().replace(/(:\w+)\([^)]*\)/g, '$1').replace(/\/+$/, '') || '/';
  return trimmed
    .split('/')
    .map((segment) => (segment.startsWith(':') || /^\{[^}]+\}$/.test(segment) ? ':' : segment))
    .join('/');
};

/** A CRUD Set `endpointId` is a route path, optionally prefixed by its method (`PATCH /api/x/:id`). */
export const parseCrudSetEndpoint = (
  endpointId: string | undefined,
  defaultMethod: string,
): { method: string; path: string } | null => {
  const trimmed = endpointId?.trim() ?? '';
  const withMethod = /^(GET|POST|PUT|PATCH|DELETE)\s+(\/\S*)$/i.exec(trimmed);
  const method = withMethod ? withMethod[1]!.toUpperCase() : defaultMethod;
  const path = (withMethod ? withMethod[2]! : trimmed).split('?')[0] ?? '';
  return path.startsWith('/') ? { method, path } : null;
};

/** `METHOD shape` — one key for a route however its parameters are named. */
export const routeShapeKey = (method: string, path: string): string => `${method.toUpperCase()} ${normalizeRouteShape(path)}`;
