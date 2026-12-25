import type { NextFunction, Request, Response } from 'express';
import {
  canAccessManagedFunction,
  resolveFunctionAccessMode,
} from '../../shared/api/contracts/server-functions/accessControl';
import { rolesHaveFunctionAccessBypass } from '../../shared/lib/server-functions/functionAccessBypass';
import {
  continueWithCurrentToken,
  hasAdminRole,
  normalizeAuthRoles,
  tryAttachAuth,
} from './auth.middleware';
import { isNeverDelegatedRoute } from './neverDelegatedRoutes';
import { withGuardRoles } from './routeGuardRoles';
import { sendUnexpectedError } from '../utils/controllerHttp';
import { builtinFunctionRegistry } from '../services/builtinFunctionRegistry.service';
import { createBuiltInRuntimePolicyMiddleware } from './builtInFunctionRuntime.middleware';

const normalizeRequestPath = (path: string): string => {
  const withoutQuery = path.split('?')[0] || '/';
  if (withoutQuery.length > 1 && withoutQuery.endsWith('/')) {
    return withoutQuery.slice(0, -1);
  }
  return withoutQuery;
};

const resolvePrincipal = (req: Request) => ({
  isAdmin: hasAdminRole(req),
  isAuthenticated: Boolean(req.auth?.userId),
  userId: req.auth?.userId,
  email: req.auth?.email,
  roles: normalizeAuthRoles(req),
});

/** Default access of a guarded router: any signed-in user, or one of the roles named. */
type RouteDefaultAccess = readonly ['authenticated'] | readonly [string, ...string[]];

/**
 * Guard of a router whose routes are in the built-in function catalog.
 *
 * - The code default (`'authenticated'` or roles) holds for every route without an access list, so
 *   a missing or partly written metadata file never opens a route.
 * - A route's access list decides for the others. On a role-guarded router it must name the roles or
 *   users it lets in: the modes "public" and "signed-in users" do not lift the code roles.
 * - Routes in `neverDelegatedRoutes.ts` stay with ADMIN and DEVELOPER whatever the list says.
 */
export const createBuiltInRouteGuard = (...defaultAccess: RouteDefaultAccess) => {
  const forAnySignedInUser = defaultAccess[0] === 'authenticated';
  const defaultRoles = forAnySignedInUser ? [] : defaultAccess.map((role) => role.toUpperCase());
  if (!forAnySignedInUser && defaultRoles.length === 0) {
    throw new Error('createBuiltInRouteGuard needs "authenticated" or at least one role.');
  }
  const runtimePolicy = createBuiltInRuntimePolicyMiddleware();

  const guard = async (req: Request, res: Response, next: NextFunction) => {
    try {
      await builtinFunctionRegistry.ensureLoaded();
      const pathname = normalizeRequestPath(req.originalUrl || req.url || '');
      const record = builtinFunctionRegistry.resolve(req.method, pathname)?.record;

      if (!req.auth?.userId) {
        tryAttachAuth(req);
      }
      const principal = resolvePrincipal(req);
      if (!principal.isAuthenticated) {
        res.status(401).json({ success: false, error: 'Missing access token.' });
        return;
      }

      const passesDefault = forAnySignedInUser || defaultRoles.some((role) => principal.roles.includes(role));
      const hasBaseRole = rolesHaveFunctionAccessBypass(principal.roles);
      const accessControl = record && record.accessControlDeclared !== false ? record.accessControl : null;

      let allowed = passesDefault;
      if (accessControl) {
        const listDecides = forAnySignedInUser
          || hasBaseRole
          || passesDefault
          || resolveFunctionAccessMode(accessControl) === 'specific';
        allowed = listDecides
          && canAccessManagedFunction(principal, accessControl)
          && (hasBaseRole || !isNeverDelegatedRoute(req.method, pathname));
      }

      if (!allowed) {
        res.status(403).json({
          success: false,
          error: 'Forbidden: insufficient permissions for this server function.',
        });
        return;
      }

      // A token from before a role change, lock or new password is refused here too (#327, M3).
      let current = false;
      await continueWithCurrentToken(req, res, () => { current = true; });
      if (!current) return;

      if (!record) {
        next();
        return;
      }
      (req as Request & { builtinFunctionRecord?: typeof record }).builtinFunctionRecord = record;
      await runtimePolicy(req, res, next);
    } catch (error) {
      sendUnexpectedError(res, error, 'Built-in route access check failed.');
    }
  };
  return withGuardRoles(guard, defaultRoles);
};
