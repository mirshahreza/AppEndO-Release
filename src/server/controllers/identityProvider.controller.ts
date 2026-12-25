import type { Request, Response } from 'express';
import { completeOAuthCallback, startOAuthFlow } from '../../core/identity/OAuthFlowEngine';
import { OAUTH_SESSION_TTL_SECONDS } from '../../core/identity/stateStore';
import { buildCookieOptions, OAUTH_BROWSER_COOKIE_NAME } from '../constants/auth';
import { IdentityProviderSettingsService } from '../services/auth/identityProviderSettings.service';
import { asyncHandler } from '../utils/asyncHandler';
import { applyAuthSideEffects, setLoginChallengeCookie } from '../utils/authCookies';
import { resolveAuthCookieSecureFlag } from '../utils/authCookieSecure';
import { sendHttpError } from '../utils/controllerHttp';
import { toAuthAuditContext } from '../utils/requestContext';
import { isHttpError } from '../errors/HttpError';

const OAUTH_COOKIE_PATH = '/api/auth/oauth';

export class IdentityProviderController {
  constructor(private readonly settingsService = new IdentityProviderSettingsService()) {}

  listProviders = asyncHandler(async (_req: Request, res: Response) => {
    const result = await this.settingsService.listProviders();
    res.json(result.body);
  }, 'Failed to load identity providers.');

  createProvider = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.settingsService.createProvider(req.body);
    res.status(result.statusCode ?? 200).json(result.body);
  }, 'Failed to create identity provider.');

  updateProvider = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.settingsService.updateProvider(String(req.params.id), req.body);
    res.json(result.body);
  }, 'Failed to update identity provider.');

  deleteProvider = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.settingsService.deleteProvider(String(req.params.id));
    res.json(result.body);
  }, 'Failed to delete identity provider.');

  testProvider = asyncHandler(async (req: Request, res: Response) => {
    const result = await this.settingsService.testProvider(String(req.params.id));
    res.json(result.body);
  }, 'Failed to test identity provider.');

  startOAuth = asyncHandler(async (req: Request, res: Response) => {
    const result = await startOAuthFlow(String(req.params.providerId), {
      reauth: req.query.reauth === '1',
      returnTo: typeof req.query.return === 'string' ? req.query.return : undefined,
    });
    // Lax, not Strict: the provider sends the browser back from another site.
    res.cookie(OAUTH_BROWSER_COOKIE_NAME, result.browserKey, {
      ...buildCookieOptions(OAUTH_SESSION_TTL_SECONDS, resolveAuthCookieSecureFlag(req)),
      path: OAUTH_COOKIE_PATH,
    });
    res.redirect(result.authorizeUrl);
  }, 'Failed to start OAuth flow.', {
    onError: (error, _req, res) => {
      if (isHttpError(error)) {
        sendHttpError(res, error, 'Failed to start OAuth flow.');
        return true;
      }
      res.redirect(`/login?error=oauth_provider`);
      return true;
    },
  });

  oauthCallback = asyncHandler(async (req: Request, res: Response) => {
    const providerId = String(req.params.providerId);
    const browserKey: unknown = req.cookies?.[OAUTH_BROWSER_COOKIE_NAME];
    res.clearCookie(OAUTH_BROWSER_COOKIE_NAME, { path: OAUTH_COOKIE_PATH });
    const result = await completeOAuthCallback({
      providerId,
      code: typeof req.query.code === 'string' ? req.query.code : undefined,
      error: typeof req.query.error === 'string' ? req.query.error : undefined,
      stateParam: typeof req.query.state === 'string' ? req.query.state : undefined,
      browserKey: typeof browserKey === 'string' ? browserKey : undefined,
      audit: toAuthAuditContext(req),
    });

    if ('errorCode' in result && result.errorCode) {
      res.redirect(`/login?error=${encodeURIComponent(result.errorCode)}`);
      return;
    }

    if ('secondFactor' in result && result.secondFactor) {
      setLoginChallengeCookie(res, result.secondFactor.challengeSecret, req);
      res.redirect(`/login?${new URLSearchParams({
        challenge: String(result.secondFactor.body.challengeId),
        return: result.returnTo,
      }).toString()}`);
      return;
    }

    if ('sessionResult' in result && result.sessionResult) {
      applyAuthSideEffects(res, result.sessionResult, req);
      res.redirect(result.returnTo);
      return;
    }

    res.redirect('/login?error=oauth_provider');
  }, 'OAuth callback failed.', {
    onError: (_error, _req, res) => {
      res.redirect('/login?error=oauth_provider');
      return true;
    },
  });
}
