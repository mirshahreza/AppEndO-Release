import { emitUserSecondFactorResetHistory } from '../../domain/record-events/userHistory';
import { findUserIdEmail } from '../../domain/users/userRepository';
import { HttpError } from '../../errors/HttpError';
import type { ActorContext, AuthAuditContext } from '../../types/requestContext';
import { notifyAccountChange } from '../auth/accountChangeNotice.service';
import { logAuthEvent } from '../auth/sessionAudit.service';
import { removeSecondFactor } from '../auth/totp.service';
import { assertActorMayManage } from './shared';

/** #327 — for a user who lost their phone and their recovery codes. Their own one they turn off in the profile. */
export async function adminResetSecondFactor(actor: ActorContext, audit: AuthAuditContext, userId: number) {
  const target = await findUserIdEmail(userId);
  if (!target) throw new HttpError(404, 'User not found.');
  await assertActorMayManage(actor, userId);
  if (Number(actor.userId) === userId) {
    throw new HttpError(400, 'Turn off your own two-step sign-in in your profile.', {
      errorKey: 'auth.public.secondFactorOwnReset',
    });
  }

  const wasOn = await removeSecondFactor(userId);
  if (wasOn) {
    await logAuthEvent(audit, 'TOTP_RESET', {
      userId,
      email: target.email,
      success: true,
      metadata: { actorUserId: actor.userId, actorEmail: actor.email },
    });
    await emitUserSecondFactorResetHistory(userId);
    notifyAccountChange(userId, 'second-factor-reset');
  }
  return { body: { success: true as const, wasOn } };
}
