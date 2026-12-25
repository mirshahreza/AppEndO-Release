import { serverText } from '../../../core/culture/serverText';
import { PLATFORM_CHANNEL_KEY } from '../../../shared/api/contracts/messaging/constants';
import { messagingChannelKey } from '../../../shared/api/contracts/messaging/normalizers';
import { userCultureContext } from '../culture/userCulture.service';
import { sendEmail } from '../email/email.service';
import { findDefaultMessagingChannel } from '../messaging/messagingSettings';
import { dispatchNotificationExplicitChannels } from '../notifications/notificationDispatch';
import { runInBackground } from './authBackground';

/** #327 M4 — what a user is told about, so a change they did not make does not stay unseen. */
const TEXT_KEYS = {
  'password-changed': 'auth.public.notice.passwordChanged',
  'email-changed': 'auth.public.notice.emailChanged',
  'second-factor-on': 'auth.public.notice.secondFactorOn',
  'second-factor-off': 'auth.public.notice.secondFactorOff',
  'second-factor-reset': 'auth.public.notice.secondFactorReset',
  'recovery-codes-renewed': 'auth.public.notice.recoveryCodesRenewed',
} as const;

export type AccountChange = keyof typeof TEXT_KEYS;

/**
 * Tells the user in the app, and by email when the email channel is on, in their own language. The user's notification
 * preferences do not apply: a thief of the session could have turned them off first.
 * `formerEmail` gets the mail too, because after a change of address the current one may be the thief's.
 */
export const notifyAccountChange = (userId: number, change: AccountChange, options: { formerEmail?: string | null } = {}): void => {
  runInBackground('Account change notice', async () => {
    const { language } = await userCultureContext(userId);
    const [title, body] = await Promise.all([
      serverText(TEXT_KEYS[change], language),
      serverText('auth.public.notice.advice', language),
    ]);
    const email = findDefaultMessagingChannel('EMAIL');
    const byEmail = email?.enabled ? [messagingChannelKey('EMAIL', email.key)] : [];
    if (options.formerEmail && byEmail.length > 0) {
      await sendEmail({ to: options.formerEmail, subject: title, text: `${title}\n\n${body}` });
    }
    await dispatchNotificationExplicitChannels({
      userId,
      title,
      body,
      severity: 'warning',
      eventType: `account.${change}`,
      channels: [messagingChannelKey('IN_APP', PLATFORM_CHANNEL_KEY), ...byEmail],
    });
  });
};
