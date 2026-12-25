import { findAuthUserRecordById, findUserIdEmail, updateUserPasswordHash } from '../../domain/users/userRepository';
import { HttpError } from '../../errors/HttpError';
import { logAuthEvent } from '../auth.service';
import { notifyAccountChange } from '../auth/accountChangeNotice.service';
import { assertPasswordPolicy } from '../auth/passwordPolicy';
import { hashPassword } from '../../utils/bcryptAsync';
import { assertActorMayManage } from './shared';
import type { ActorContext, AuthAuditContext } from '../../types/requestContext';
import {
  dispatchResetPasswordNotification,
  generateRandomPassword,
} from '../../utils/usersHelpers';

export async function adminChangePassword(
  actor: ActorContext,
  audit: AuthAuditContext,
  userId: number,
  newPassword: string,
) {
  const target = await findAuthUserRecordById(userId);
  if (!target) {
    throw new HttpError(404, 'User not found.');
  }
  await assertActorMayManage(actor, userId);

  const password = String(newPassword ?? '');
  assertPasswordPolicy(password, { roles: target.roles, username: target.username, email: target.email });
  const nextHash = await hashPassword(password);
  await updateUserPasswordHash(nextHash, userId, true); // #437 — set by an admin, so the user must replace it
  notifyAccountChange(userId, 'password-changed');

  await logAuthEvent(audit, 'CHANGE_PASSWORD', {
    userId,
    email: target.email,
    success: true,
    metadata: {
      mode: 'admin-change-password',
      actorUserId: actor.userId,
      actorEmail: actor.email,
    },
  });

  return { body: { success: true as const } };
}

export async function adminResetPassword(
  actor: ActorContext,
  audit: AuthAuditContext,
  userId: number,
) {
  const target = await findUserIdEmail(userId);
  if (!target) {
    throw new HttpError(404, 'User not found.');
  }
  await assertActorMayManage(actor, userId);

  const generatedPassword = generateRandomPassword();
  const nextHash = await hashPassword(generatedPassword);
  await updateUserPasswordHash(nextHash, userId, true); // #437 — set by an admin, so the user must replace it
  notifyAccountChange(userId, 'password-changed');

  dispatchResetPasswordNotification(target.email);

  await logAuthEvent(audit, 'CHANGE_PASSWORD', {
    userId,
    email: target.email,
    success: true,
    metadata: {
      mode: 'admin-reset-random-password',
      actorUserId: actor.userId,
      actorEmail: actor.email,
      notification: 'queued',
    },
  });

  return { body: { success: true as const, delivery: 'queued' as const } };
}
