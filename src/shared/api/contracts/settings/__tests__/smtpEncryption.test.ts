import { describe, expect, it } from 'vitest';

import {
  SMTP_ENCRYPTION_OPTIONS,
  smtpEncryptionTitleKey,
  smtpEncryptionToSecure,
  smtpSecureToEncryption,
} from '../smtpEncryption';

describe('SMTP encryption options', () => {
  it('pairs STARTTLS with 587 and implicit TLS with 465', () => {
    const port = (mode: string) => SMTP_ENCRYPTION_OPTIONS.find((option) => option.value === mode)?.typicalPort;
    expect(port('starttls')).toBe(587);
    expect(port('implicitTls')).toBe(465);
  });

  it('maps secure to the mode and back, and names the title key', () => {
    expect(smtpSecureToEncryption(true)).toBe('implicitTls');
    expect(smtpEncryptionToSecure('starttls')).toBe(false);
    expect(smtpEncryptionTitleKey(false)).toBe('settings.forms.email.encryption.starttls.title');
  });
});
