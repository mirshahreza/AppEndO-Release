import { describe, expect, it } from 'vitest';
import { redactSecretsInText, sanitizeClientPayloadForLog, sanitizeRequestPayloadForLog } from '../httpLogging';
import { redactLogRow } from '../redactLogRow';

const clean = (value: unknown) => sanitizeClientPayloadForLog(value).sanitized as Record<string, unknown>;

describe('secrets in request logs (#327 L10)', () => {
  it('masks every field whose name says it is a secret', () => {
    const names = ['token', 'otpCode', 'clientSecret', 'apiKey', 'smtpPass', 'connectionString', 'accessTokenSecret',
      'x-api-key', 'x-appendo-api-key', 'giteaAccessToken', 'newPassword', 'password_hash', 'Authorization', 'Set-Cookie', 'recoveryCode'];
    const output = clean(Object.fromEntries(names.map((name) => [name, 'hunter2-value'])));
    expect(Object.values(output)).toEqual(names.map(() => '[REDACTED]'));
    expect(clean({ otpCode: 123456 })).toEqual({ otpCode: '[REDACTED]' });
  });

  it('keeps counts, switches and ordinary names', () => {
    const plain = { maxTokens: 4096, hasClientSecret: true, countryCode: 'IR', code: 'A1', passengerName: 'Ann', compass: 'N', state: 'open' };
    const { state: _state, ...noState } = plain;
    expect(clean(noState)).toEqual(noState);
  });

  it('logs only the first values of a very large request, and says so', () => {
    const { sanitized, stats } = sanitizeRequestPayloadForLog({ body: Array.from({ length: 5_000 }, () => 1) });
    expect((sanitized as { body: number[] }).body).toHaveLength(1_999);
    expect(stats).toMatchObject({ removedExcessFields: 3_001 });
    expect((clean({ body: Array.from({ length: 5_000 }, () => 1) }).body as number[])).toHaveLength(5_000);
  });

  it('masks the answer of an identity provider', () => {
    expect(clean({ query: { code: 'abc', state: 'xyz' } })).toEqual({ query: { code: '[REDACTED]', state: '[REDACTED]' } });
  });

  it('masks the bodies of two-step sign-in', () => {
    const uri = 'otpauth://totp/App:me?secret=JBSWY3DP&issuer=App';
    expect(JSON.stringify(clean({ otpCode: '123456', secret: 'JBSWY3DP', otpauthUri: uri, recoveryCodes: ['AAAA-BBBB-CCCC-DDDD'] })))
      .not.toMatch(/123456|JBSWY3DP|AAAA/);
  });

  it('masks a secret inside a longer text', () => {
    expect(redactSecretsInText('https://x.io/reset-password?token=abc123&challenge=4&country_code=IR'))
      .toBe('https://x.io/reset-password?token=[REDACTED]&challenge=4&country_code=IR');
    expect(redactSecretsInText('server=db;user=sa;password=hunter2;encrypt=true')).toBe('server=db;user=sa;password=[REDACTED];encrypt=true');
    expect(redactSecretsInText('postgres://app:hunter2@db/app')).toBe('postgres://app:[REDACTED]@db/app');
    expect(redactSecretsInText('Bearer abcdefghijkl')).toBe('Bearer [REDACTED]');
    expect(redactSecretsInText('{"refreshToken":"abc","a":"b"}')).toBe('{"refreshToken":"[REDACTED]","a":"b"}');
  });

  it('cleans rows that are already stored, once', () => {
    const mail = { context: 'EmailService', message: 'Email not sent', metaJson: JSON.stringify({ to: 'a@x.io', text: 'code is 123456' }) };
    const cleaned = redactLogRow(mail)!;
    expect(cleaned.metaJson).toBe(JSON.stringify({ to: 'a@x.io' }));
    expect(redactLogRow({ ...mail, ...cleaned })).toBeNull();
    expect(redactLogRow({ context: 'HTTP', message: 'GET /api/x?token=abc', metaJson: null })?.message).toBe('GET /api/x');
  });
});
