import { Router, type Express } from 'express';
import { AuthController } from '../controllers/auth.controller';
import { IdentityProviderController } from '../controllers/identityProvider.controller';
import { requireAdminOrDeveloper, requireAuth, requireRole, optionalAuth } from '../middleware/auth.middleware';
import { resolveAuthRateLimitKey } from '../middleware/authRateLimitKey';
import { createKeyedRateLimiter } from '../middleware/rateLimit';
import { createBuiltInRouteGuard } from '../middleware/builtInFunctionAccess.middleware';

const authLoginAsRateLimit = createKeyedRateLimiter({
  keyPrefix: 'auth-loginas',
  maxPerMinute: 10,
  keyFor: resolveAuthRateLimitKey,
});

export const mountAuthRoutes = (app: Express, controller = new AuthController()): void => {
  const router = Router();
  const identityController = new IdentityProviderController();
  const adminOnly = requireRole('ADMIN');

  // Login, sign-up, password reset, code sending and refresh are rate limited by the central API
  // exposure guard (issue #290, src/server/config/apiExposure.ts), keyed by the real client IP.
  router.get('/config', controller.getPublicConfig);
  router.get('/oauth/:providerId/start', identityController.startOAuth);
  router.get('/oauth/:providerId/callback', identityController.oauthCallback);
  router.get('/identity-providers', requireAuth, adminOnly, identityController.listProviders);
  router.post('/identity-providers', requireAuth, adminOnly, identityController.createProvider);
  router.put('/identity-providers/:id', requireAuth, adminOnly, identityController.updateProvider);
  router.delete('/identity-providers/:id', requireAuth, adminOnly, identityController.deleteProvider);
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
  router.post('/login-as/:id', requireAuth, createBuiltInRouteGuard('ADMIN'), authLoginAsRateLimit, controller.loginAs);
  router.post(
    '/private-vertical/member-portal-login-as',
    requireAuth,
    requireAdminOrDeveloper,
    authLoginAsRateLimit,
    controller.verticalProductMemberPortalLoginAs,
  );
  router.post('/refresh', controller.refresh);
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
