import { Router, type Express, type Request, type RequestHandler } from 'express';
import { REFRESH_COOKIE_NAME } from '../constants/auth';
import { AuthController } from '../controllers/auth.controller';
import { IdentityProviderController } from '../controllers/identityProvider.controller';
import { SecondFactorController } from '../controllers/secondFactor.controller';
import { requireAdminOrDeveloper, requireAuth, requireRole, optionalAuth, verifyRefreshToken } from '../middleware/auth.middleware';
import { resolveAuthRateLimitKey } from '../middleware/authRateLimitKey';
import { requireOwnSession, requireRecentAuth } from '../middleware/requireRecentAuth';
import { createKeyedRateLimiter } from '../middleware/rateLimit';
import { createBuiltInRouteGuard } from '../middleware/builtInFunctionAccess.middleware';

const authLoginAsRateLimit = createKeyedRateLimiter({
  keyPrefix: 'auth-loginas',
  maxPerMinute: 10,
  keyFor: resolveAuthRateLimitKey,
});

const refreshPerUser = createKeyedRateLimiter({
  keyPrefix: 'auth-refresh',
  maxPerMinute: 60,
  keyFor: (req) => String(refreshUserId(req)),
});

const refreshUserId = (req: Request): number | null => {
  const token = req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined;
  return token ? verifyRefreshToken(token)?.sub ?? null : null;
};

/** Per signed-in user (#327, L13). Without a valid cookie nobody is named, and the per-IP limit applies. */
const authRefreshRateLimit: RequestHandler = (req, res, next) => {
  if (refreshUserId(req) === null) next();
  else refreshPerUser(req, res, next);
};

export const mountAuthRoutes = (app: Express, controller = new AuthController()): void => {
  const router = Router();
  const identityController = new IdentityProviderController();
  const secondFactorController = new SecondFactorController();
  const adminOnly = requireRole('ADMIN');

  // Login, sign-up, password reset, code sending and refresh are rate limited by the central API
  // exposure guard (issue #290, src/server/config/apiExposure.ts), keyed by the real client IP.
  router.get('/config', controller.getPublicConfig);
  router.get('/oauth/:providerId/start', identityController.startOAuth);
  router.get('/oauth/:providerId/callback', identityController.oauthCallback);
  router.get('/identity-providers', requireAuth, adminOnly, identityController.listProviders);
  router.post('/identity-providers', requireAuth, adminOnly, requireRecentAuth, identityController.createProvider);
  router.put('/identity-providers/:id', requireAuth, adminOnly, requireRecentAuth, identityController.updateProvider);
  router.delete('/identity-providers/:id', requireAuth, adminOnly, requireRecentAuth, identityController.deleteProvider);
  router.post('/identity-providers/:id/test', requireAuth, adminOnly, identityController.testProvider);
  router.post('/login', controller.login);
  router.post('/register', controller.register);
  router.post('/resend-verification', controller.resendVerification);
  router.post('/forgot-password', controller.forgotPassword);
  router.post('/reset-password', controller.resetPassword);
  router.post('/verify-email', controller.verifyEmail);
  router.get('/verify-email', controller.verifyEmail);
  // Login-as is a delegable permission: access comes from the persisted accessControl of the
  // built-in function `fn-auth-loginas` (default ADMIN + DEVELOPER; an admin can grant it to any role).
  router.post('/login-as/:id', requireAuth, createBuiltInRouteGuard('ADMIN'), authLoginAsRateLimit, requireRecentAuth, controller.loginAs);
  router.post(
    '/private-vertical/member-portal-login-as',
    requireAuth,
    requireAdminOrDeveloper,
    authLoginAsRateLimit,
    requireRecentAuth,
    controller.verticalProductMemberPortalLoginAs,
  );
  router.post('/refresh', authRefreshRateLimit, controller.refresh);
  router.post('/reauth', requireAuth, requireOwnSession, secondFactorController.reauth);
  router.get('/second-factor', requireAuth, requireOwnSession, secondFactorController.status);
  router.post('/second-factor/enrol', requireAuth, requireOwnSession, secondFactorController.enrol);
  router.post('/second-factor/confirm', requireAuth, requireOwnSession, secondFactorController.confirm);
  // These two ask for a code themselves (turning off also for the password), which is a fresh proof already.
  router.post('/second-factor/recovery-codes', requireAuth, requireOwnSession, secondFactorController.renewCodes);
  router.post('/second-factor/turn-off', requireAuth, requireOwnSession, secondFactorController.turnOff);
  router.post('/logout', controller.logout);
  router.post('/change-password', requireAuth, controller.changePassword);
  router.delete('/account', requireAuth, controller.deleteAccount);
  router.get('/me', optionalAuth, controller.me);
  router.get('/context', requireAuth, controller.context);
  router.get('/sessions', requireAuth, controller.listSessions);
  router.delete('/sessions/:jti', requireAuth, controller.revokeSession);
  router.delete('/sessions', requireAuth, controller.revokeAllSessions);
  router.get('/my-audit-logs', requireAuth, controller.myAuditLogs);
  router.get('/audit-logs', requireAuth, requireRole('ADMIN'), controller.adminAuditLogs);

  app.use('/api/auth', router);
};
