export { sendSms, buildSmsGatewayRequestUrl, type SendSmsInput, type SendSmsResult } from './sendSms';
export {
  sendPushNotification,
  type SendPushNotificationInput,
  type SendPushNotificationResult,
} from './sendPushNotification';
export { resolveSmsGatewayPort, normalizeSmsDestination } from './smsPort';

/** Legacy VERTICAL self-registration SMS subject (VERTICAL_BaseInformation). */
export const VERTICAL_SMS_SUBJECT_SELF_REGISTRATION = 111225;

/** Legacy push outbox subject. */
const VERTICAL_PUSH_SUBJECT_GENERAL = 111220;
