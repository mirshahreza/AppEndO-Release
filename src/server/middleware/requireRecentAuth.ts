import type { Request, RequestHandler, Response } from 'express';
import { readAssistantDispatchMark } from '../domain/client-context/assistantDispatchMark';
import { REAUTH_NOT_POSSIBLE_CODE, REAUTH_REQUIRED_CODE } from '../../shared/api/contracts/auth/secondFactor';

/** A sign-in counts as recent this long. */
export const RECENT_AUTH_SECONDS = 10 * 60;
/** Two nodes whose clocks differ a little. */
const CLOCK_DRIFT_SECONDS = 60;

const refuse = (res: Response, code: string, error: string, errorKey: string): void => {
  res.status(403).json({ success: false, code, error, errorKey });
};

/** False, with the answer sent, when the caller is not a person in their own session. */
const isOwnSession = (req: Request, res: Response): boolean => {
  if (readAssistantDispatchMark(req)) {
    refuse(
      res,
      REAUTH_NOT_POSSIBLE_CODE,
      'This action needs a person who signed in moments ago, so the assistant and outside programs cannot do it. The user can do it on its own page in the application.',
      'auth.public.reauth.notForAssistant',
    );
    return false;
  }
  if (req.impersonatorId !== undefined || req.auth?.actorUserId !== undefined) {
    refuse(
      res,
      REAUTH_NOT_POSSIBLE_CODE,
      'This action is not allowed while you are signed in as another user.',
      'auth.public.reauth.notWhileLoginAs',
    );
    return false;
  }
  return true;
};

/** #327 — for the user's own second factor: not the assistant, not an outside program, not a login-as session. */
export const requireOwnSession: RequestHandler = (req, res, next) => {
  if (isOwnSession(req, res)) next();
};

/**
 * #327 M2 — the person signed in, or proved again who they are, within the last ten minutes. The client shows
 * its dialog on `REAUTH_REQUIRED`, calls `POST /api/auth/reauth`, and repeats the request once. A caller
 * without `auth_time` (a key of an outside program, a background run, an old session) does not pass.
 * Put it after the guard that signs the caller in.
 */
export const requireRecentAuth: RequestHandler = (req, res, next) => {
  if (!isOwnSession(req, res)) return;
  const now = Math.floor(Date.now() / 1000);
  const authTime = req.auth?.authTime;
  if (authTime !== undefined && authTime <= now + CLOCK_DRIFT_SECONDS && now - authTime <= RECENT_AUTH_SECONDS) {
    next();
    return;
  }
  refuse(res, REAUTH_REQUIRED_CODE, 'Confirm that it is you, then try again.', 'auth.public.reauth.required');
};
