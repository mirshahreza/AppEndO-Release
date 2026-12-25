import crypto from 'node:crypto';

/** Time-based one-time codes, RFC 6238: SHA-1, 6 digits, 30 seconds. Pure functions. */
const STEP_SECONDS = 30;
const DIGITS = 6;
const SECRET_BYTES = 20;
/** Clocks differ a little, and typing takes time: the step before and the one after count too. */
const DRIFT_STEPS = 1;
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export const encodeBase32 = (bytes: Uint8Array): string => {
  let text = '';
  let buffer = 0;
  let bits = 0;
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      text += BASE32[(buffer >> bits) & 31];
    }
    buffer &= (1 << bits) - 1;
  }
  return bits > 0 ? text + BASE32[(buffer << (5 - bits)) & 31] : text;
};

export const decodeBase32 = (text: string): Buffer => {
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const char of text.toUpperCase().replace(/[\s=-]/g, '')) {
    const value = BASE32.indexOf(char);
    if (value < 0) throw new Error('Not a base32 value.');
    buffer = (buffer << 5) | value;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 255);
    }
    buffer &= (1 << bits) - 1;
  }
  return Buffer.from(bytes);
};

/** A new key: 160 random bits, as base32 text. */
export const generateTotpSecret = (): string => encodeBase32(crypto.randomBytes(SECRET_BYTES));

export const totpStepAt = (timeMs: number): number => Math.floor(timeMs / 1000 / STEP_SECONDS);

/** The code of one 30-second step (RFC 4226 truncation). */
export const totpCodeOfStep = (key: Buffer, step: number, digits: number = DIGITS): string => {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const mac = crypto.createHmac('sha1', key).update(counter).digest();
  const offset = mac[mac.length - 1]! & 15;
  const number = mac.readUInt32BE(offset) & 0x7fffffff;
  return String(number % 10 ** digits).padStart(digits, '0');
};

/** The step `code` belongs to, or null. Every allowed step is compared, whichever matches. */
export const findTotpStep = (secret: string, code: string, timeMs: number): number | null => {
  if (!/^\d{6}$/.test(code)) return null;
  const key = decodeBase32(secret);
  const now = totpStepAt(timeMs);
  const given = Buffer.from(code);
  let found: number | null = null;
  for (let step = now - DRIFT_STEPS; step <= now + DRIFT_STEPS; step += 1) {
    if (step >= 0 && crypto.timingSafeEqual(Buffer.from(totpCodeOfStep(key, step)), given)) found = step;
  }
  return found;
};

/** What an authenticator app reads from the QR code. */
export const buildOtpauthUri = (input: { issuer: string; account: string; secret: string }): string => {
  const issuer = input.issuer.replace(/:/g, ' ').trim() || 'AppEndO';
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(input.account)}`;
  return `otpauth://totp/${label}?secret=${input.secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=${DIGITS}&period=${STEP_SECONDS}`;
};

/** 80 random bits, shown as XXXX-XXXX-XXXX-XXXX. */
export const generateRecoveryCode = (): string =>
  (encodeBase32(crypto.randomBytes(10)).match(/.{4}/g) ?? []).join('-');

export type SecondFactorCode = { kind: 'totp' | 'recovery'; value: string };

/** Reads what a person typed: spaces, dashes, and Persian or Arabic digits are fine. */
export const parseSecondFactorCode = (typed: string): SecondFactorCode | null => {
  const text = typed
    .replace(/[\u06F0-\u06F9]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[\u0660-\u0669]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[\s-]/g, '')
    .toUpperCase();
  if (/^\d{6}$/.test(text)) return { kind: 'totp', value: text };
  return /^[A-Z2-7]{16}$/.test(text) ? { kind: 'recovery', value: text } : null;
};
