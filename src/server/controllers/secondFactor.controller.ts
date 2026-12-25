import type { Request, Response } from 'express';
import { REFRESH_COOKIE_NAME } from '../constants/auth';
import { HttpError, isHttpError } from '../errors/HttpError';
import { reauthenticate } from '../services/auth/reauth.service';
import {
  confirmTotpEnrolment,
  readSecondFactorStatus,
  renewRecoveryCodes,
  startTotpEnrolment,
  turnSecondFactorOff,
} from '../services/auth/totp.service';
import { asyncHandler } from '../utils/asyncHandler';
import { applyAuthSideEffects } from '../utils/authCookies';
import { toAuthAuditContext } from '../utils/requestContext';

const ownAccount = (req: Request) => {
  const userId = req.auth?.userId;
  if (!userId) throw new HttpError(401, 'Unauthorized.');
  return { userId, email: req.auth?.email, audit: toAuthAuditContext(req) };
};

/** Codes come as `otpCode`, a name the request log masks. */
const textOf = (req: Request, field: 'password' | 'otpCode'): string => {
  const value: unknown = req.body?.[field];
  return typeof value === 'string' ? value.slice(0, 1024) : '';
};

/** #327 — the signed-in user's own second factor, and the new proof of who they are. */
export class SecondFactorController {
  status = asyncHandler(async (req: Request, res: Response) => {
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, ...await readSecondFactorStatus(ownAccount(req).userId) });
  }, 'Failed to read two-step sign-in.');

  enrol = asyncHandler(async (req: Request, res: Response) => {
    const enrolment = await startTotpEnrolment({ ...ownAccount(req), password: textOf(req, 'password') });
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, ...enrolment });
  }, 'Failed to start two-step sign-in.');

  confirm = asyncHandler(async (req: Request, res: Response) => {
    const result = await confirmTotpEnrolment({ ...ownAccount(req), code: textOf(req, 'otpCode') });
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, ...result });
  }, 'Failed to turn two-step sign-in on.');

  renewCodes = asyncHandler(async (req: Request, res: Response) => {
    const result = await renewRecoveryCodes({ ...ownAccount(req), code: textOf(req, 'otpCode') });
    res.set('Cache-Control', 'no-store');
    res.json({ success: true, ...result });
  }, 'Failed to make new recovery codes.');

  turnOff = asyncHandler(async (req: Request, res: Response) => {
    await turnSecondFactorOff({ ...ownAccount(req), password: textOf(req, 'password'), code: textOf(req, 'otpCode') });
    res.json({ success: true });
  }, 'Failed to turn two-step sign-in off.');

  reauth = asyncHandler(async (req: Request, res: Response) => {
    const refreshToken: unknown = req.cookies?.[REFRESH_COOKIE_NAME];
    const result = await reauthenticate({
      ...ownAccount(req),
      password: textOf(req, 'password'),
      code: textOf(req, 'otpCode'),
      refreshToken: typeof refreshToken === 'string' ? refreshToken : undefined,
    });
    applyAuthSideEffects(res, result, req);
    res.json(result.body);
  }, 'Failed to confirm your sign-in.', {
    onError: (error, req, res) => {
      if (isHttpError(error) && error.body.clearCookies) applyAuthSideEffects(res, { clearCookies: true }, req);
      return false;
    },
  });
}
