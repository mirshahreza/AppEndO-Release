export type SmtpEncryptionMode = 'starttls' | 'implicitTls';

/**
 * SMTP transport encryption. STARTTLS connects in plain text and upgrades (port 587);
 * implicit TLS (SMTPS) is encrypted from the first byte (port 465). Visible text comes from
 * the culture keys `settings.forms.email.encryption.<value>.*`.
 */
export const SMTP_ENCRYPTION_OPTIONS: ReadonlyArray<{
  value: SmtpEncryptionMode;
  typicalPort: number;
}> = [
  { value: 'starttls', typicalPort: 587 },
  { value: 'implicitTls', typicalPort: 465 },
];

export const smtpSecureToEncryption = (secure: boolean): SmtpEncryptionMode =>
  (secure ? 'implicitTls' : 'starttls');

export const smtpEncryptionToSecure = (mode: SmtpEncryptionMode): boolean =>
  mode === 'implicitTls';

/** Culture key of the encryption's short name, for summaries. */
export const smtpEncryptionTitleKey = (secure: boolean): string =>
  `settings.forms.email.encryption.${smtpSecureToEncryption(secure)}.title`;
