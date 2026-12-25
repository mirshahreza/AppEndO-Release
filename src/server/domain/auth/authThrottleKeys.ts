import { createHmac } from 'node:crypto';
import { getAuthSecrets } from '../../config/authSecrets';
import { clientIpBucket } from '../../utils/clientIpBucket';

/** `account-ip` counts one account from one network; it is the share of a network the user signs in from. */
export type AuthThrottleKind = 'account' | 'account-ip' | 'ip' | 'otp-send';

export type AuthThrottleBucket = { kind: AuthThrottleKind; key: string };

/** Who a sign-in is for: the user, or the typed identifier when no such user exists. */
export type AuthThrottleSubject = { userId: number } | { identifier: string };

/** Keyed hash, so the table names no user and no address. */
const hashKey = (value: string): string =>
  createHmac('sha256', `auth-throttle:${getAuthSecrets().accessTokenSecret}`).update(value).digest('hex');

const subjectText = (subject: AuthThrottleSubject): string => (
  'userId' in subject ? `u:${subject.userId}` : `i:${subject.identifier.trim().toLowerCase()}`
);

export const accountBucket = (subject: AuthThrottleSubject): AuthThrottleBucket => ({
  kind: 'account',
  key: hashKey(subjectText(subject)),
});

export const accountIpBucket = (subject: AuthThrottleSubject, ip: string): AuthThrottleBucket => ({
  kind: 'account-ip',
  key: hashKey(`${subjectText(subject)}|${clientIpBucket(ip)}`),
});

export const ipBucket = (ip: string): AuthThrottleBucket => ({ kind: 'ip', key: hashKey(clientIpBucket(ip)) });

export const otpSendBucket = (userId: number): AuthThrottleBucket => ({ kind: 'otp-send', key: hashKey(`u:${userId}`) });
