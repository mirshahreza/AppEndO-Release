import { Router, type Express, type RequestHandler } from 'express';
import { UsersController } from '../controllers/users.controller';
import { createBuiltInRouteGuard } from '../middleware/builtInFunctionAccess.middleware';
import { requireRecentAuth } from '../middleware/requireRecentAuth';
import { requireUsersListAccess } from '../middleware/usersListAccess.middleware';
import { UsersService } from '../services/users.service';

/** The user form saves everything in one request: only roles, a password or another email need a recent sign-in. */
const recentAuthForAccountChange: RequestHandler = (req, res, next) => {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const sensitive = ['password', 'role', 'roles', 'email'].some((field) => body[field] !== undefined && body[field] !== '');
  if (sensitive) requireRecentAuth(req, res, next);
  else next();
};

/** An account without a role is harmless; one with roles is a way to hand them out. */
const recentAuthForRoles: RequestHandler = (req, res, next) => {
  const { role, roles } = (req.body ?? {}) as Record<string, unknown>;
  if (role || (Array.isArray(roles) ? roles.length > 0 : roles)) requireRecentAuth(req, res, next);
  else next();
};

export const mountUsersRoutes = (app: Express): void => {
  const service = new UsersService();
  const controller = new UsersController(service);
  const routeGuard = createBuiltInRouteGuard('ADMIN');

  app.get('/api/users/:id/avatar-xs', requireUsersListAccess, controller.getUserAvatarXs);

  const usersRouter = Router();
  usersRouter.get('/', controller.listUsers);
  usersRouter.post('/', recentAuthForRoles, controller.createUser);
  usersRouter.post('/:id/change-password', requireRecentAuth, controller.changePassword);
  // Nobody learns the random password this sets, so it gives no access to anyone.
  usersRouter.post('/:id/reset-password', controller.resetPassword);
  usersRouter.put('/:id', recentAuthForAccountChange, controller.updateUser);
  usersRouter.put('/:id/profile', controller.updateUserProfile);
  usersRouter.put('/:id/roles', requireRecentAuth, controller.updateUserRoles);
  usersRouter.get('/:id/attributes', controller.getUserAttributes);
  usersRouter.put('/:id/attributes', controller.updateUserAttributes);
  usersRouter.get('/:id/session-preview', controller.getUserSessionPreview);
  usersRouter.delete('/:id/second-factor', requireRecentAuth, controller.resetSecondFactor);
  usersRouter.delete('/:id', controller.deleteUser);
  usersRouter.patch('/:id/lock', requireRecentAuth, controller.lockUser);
  usersRouter.patch('/:id/unlock', requireRecentAuth, controller.unlockUser);
  usersRouter.patch('/:id/locked', requireRecentAuth, controller.setUserLocked);
  usersRouter.get('/:id/devices', controller.listDevices);

  app.use('/api/users', routeGuard, usersRouter);

  const rolesRouter = Router();
  rolesRouter.get('/', controller.listRoles);
  rolesRouter.post('/', controller.createRole);
  rolesRouter.put('/:id', controller.updateRole);
  rolesRouter.get('/:id/attributes', controller.getRoleAttributes);
  rolesRouter.put('/:id/attributes', controller.updateRoleAttributes);
  rolesRouter.delete('/:id', controller.deleteRole);

  app.use('/api/roles', routeGuard, rolesRouter);
};
