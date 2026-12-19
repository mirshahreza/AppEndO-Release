import { describe, expect, it } from 'vitest';

import { DEFAULT_EMAIL_SMTP } from '../constants';
import {
  isPlatformMessagingConfigCurrent,
  normalizePlatformMessagingConfig,
  parseHttpChannelInput,
  parseMessagingChannelInput,
  parseMessagingChannelKey,
  splitMessagingChannelKey,
} from '../normalizers';
import {
  escapeJsonStringContent,
  escapeUrlComponent,
  findUnknownPlaceholders,
  renderTemplate,
} from '../template';

const validInput = {
  name: 'Main SMS',
  enabled: true,
  method: 'POST',
  urlTemplate: 'https://sms.example.com/v1/{secret.apiKey}/send',
  headers: [{ name: 'X-Trace', valueTemplate: 'appendo' }],
  bodyFormat: 'json',
  bodyTemplate: '{"to":"{recipient.mobile}","text":"{body}"}',
  recipientField: 'mobile',
  success: { jsonPath: 'return.status', equals: '200' },
  timeoutMs: 5000,
  secrets: [{ name: 'apiKey', value: 'k-123' }],
};

describe('messaging templates', () => {
  it('fills placeholders with escaped values and leaves unknown ones', () => {
    const values = { body: 'say "hi"\nnow', title: 'T' };
    expect(renderTemplate('{"text":"{body}","x":"{other}"}', values, escapeJsonStringContent))
      .toBe('{"text":"say \\"hi\\"\\nnow","x":"{other}"}');
    expect(renderTemplate('https://x.test/?m={body}', values, escapeUrlComponent))
      .toBe('https://x.test/?m=say%20%22hi%22%0Anow');
  });

  it('finds placeholders that are not allowed', () => {
    expect(findUnknownPlaceholders('{recipient.mobile} {secret.apiKey} {secret.other} {phone}', ['apiKey']))
      .toEqual(['secret.other', 'phone']);
  });
});

describe('parseHttpChannelInput', () => {
  it('accepts a valid channel', () => {
    const parsed = parseHttpChannelInput(validInput, []);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.input.secrets).toEqual([{ name: 'apiKey', value: 'k-123' }]);
      expect(parsed.input.success).toEqual({ jsonPath: 'return.status', equals: '200' });
    }
  });

  it('refuses a duplicate name, case-insensitive', () => {
    const parsed = parseHttpChannelInput(validInput, ['main sms']);
    expect(parsed).toEqual({ ok: false, error: 'Another channel already has this name.' });
  });

  it('refuses an unknown placeholder', () => {
    const parsed = parseHttpChannelInput({ ...validInput, bodyTemplate: '{"to":"{phone}"}' }, []);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.error).toContain('{phone}');
  });

  it('drops the body of a GET channel', () => {
    const parsed = parseHttpChannelInput({ ...validInput, method: 'GET' }, []);
    expect(parsed.ok && parsed.input.bodyFormat).toBe('none');
    expect(parsed.ok && parsed.input.bodyTemplate).toBe('');
  });

  it('refuses a non-http URL and a bad secret name', () => {
    expect(parseHttpChannelInput({ ...validInput, urlTemplate: 'ftp://x' }, []).ok).toBe(false);
    expect(parseHttpChannelInput({ ...validInput, secrets: [{ name: '1bad', value: '' }] }, []).ok).toBe(false);
  });
});

describe('channel keys and config', () => {
  it('parses dispatch keys of every kind', () => {
    expect(parseMessagingChannelKey('email:Platform')).toBe('EMAIL:platform');
    expect(parseMessagingChannelKey('PUSH:abcd1234')).toBe('PUSH:abcd1234');
    expect(parseMessagingChannelKey('HTTP:abcd1234')).toBe('HTTP:abcd1234');
    expect(parseMessagingChannelKey('in_app:platform')).toBe('IN_APP:platform');
    expect(parseMessagingChannelKey('HTTP:short')).toBeNull();
    expect(parseMessagingChannelKey('EMAIL')).toBeNull();
    expect(parseMessagingChannelKey('SMS:abcd1234')).toBeNull();
    expect(splitMessagingChannelKey('PUSH:abcd1234')).toEqual({ kind: 'PUSH', key: 'abcd1234' });
  });

  it('every dispatch key fits the 16-character ledger column', () => {
    for (const kind of ['IN_APP', 'EMAIL', 'PUSH', 'HTTP']) {
      expect(`${kind}:abcd1234`.length).toBeLessThanOrEqual(16);
    }
  });

  it('tells an old (#51) blob from a current one', () => {
    expect(isPlatformMessagingConfigCurrent({ inApp: { enabled: true }, httpChannels: [] })).toBe(false);
    expect(isPlatformMessagingConfigCurrent({ version: 2, channels: [] })).toBe(true);
  });

  it('normalizes a stored config: one in-app channel, valid keys, defaults that exist', () => {
    const config = normalizePlatformMessagingConfig({
      version: 2,
      channels: [
        { kind: 'EMAIL', key: 'mail0001', name: 'Support' },
        { kind: 'PUSH', key: 'app00001', name: 'Shop app', topicNamespace: 'shop' },
        { kind: 'HTTP', key: 'abcd1234', name: 'SMS', method: 'GET', recipientField: 'mobile' },
        { kind: 'HTTP', key: 'bad', name: 'B' },
        { kind: 'HTTP', key: 'abcd1234', name: 'Repeated' },
        { kind: 'SMS', key: 'zzzz0000', name: 'Unknown kind' },
      ],
      defaults: { email: 'mail0001', push: 'missing0' },
      sms: { channelKey: 'abcd1234', prefixRoutes: [{ prefix: '+98', channelKey: 'mail0001' }] },
    });
    expect(config.channels.map((channel) => `${channel.kind}:${channel.key}`))
      .toEqual(['IN_APP:platform', 'EMAIL:mail0001', 'PUSH:app00001', 'HTTP:abcd1234']);
    expect(config.defaults).toEqual({ email: 'mail0001', push: null });
    expect(config.sms).toEqual({ channelKey: 'abcd1234', prefixRoutes: [] });
  });
});

describe('email channel SMTP', () => {
  it('keeps each email channel\'s SMTP and fills what is missing', () => {
    const config = normalizePlatformMessagingConfig({
      version: 2,
      channels: [
        { kind: 'EMAIL', key: 'mail0001', name: 'Support', smtp: { host: ' smtp.example.com ', port: 465, secure: true, user: 'a', fromEmail: 'Support@Example.com' } },
        { kind: 'EMAIL', key: 'mail0002', name: 'Sales', smtp: { port: 99999 } },
      ],
    });
    const [support, sales] = config.channels.filter((channel) => channel.kind === 'EMAIL');
    expect(support.kind === 'EMAIL' && support.smtp).toEqual({
      host: 'smtp.example.com', port: 465, secure: true, user: 'a', fromEmail: 'support@example.com', fromName: 'AppEndO',
    });
    expect(sales.kind === 'EMAIL' && sales.smtp).toEqual(DEFAULT_EMAIL_SMTP);
  });

  it('validates the SMTP of an email channel input', () => {
    const base = { kind: 'EMAIL', name: 'Support' };
    expect(parseMessagingChannelInput({ ...base, smtp: { port: 0 } }, [], null).ok).toBe(false);
    expect(parseMessagingChannelInput({ ...base, smtp: { port: 587, host: 'smtp.example.com' } }, [], null))
      .toEqual({ ok: false, error: 'From email is required when an SMTP host is set.' });
    expect(parseMessagingChannelInput({ ...base, smtp: { port: 587, fromEmail: 'not-an-address' } }, [], null).ok).toBe(false);
    const parsed = parseMessagingChannelInput({ ...base, smtp: { port: 587, host: 'smtp.example.com', fromEmail: 'a@example.com' }, smtpPass: 'p', clearPassword: true }, [], null);
    expect(parsed.ok && parsed.input.kind === 'EMAIL' && parsed.input.smtpPass).toBe('p');
  });
});

describe('parseMessagingChannelInput', () => {
  it('needs a kind on create and refuses a second in-app channel', () => {
    expect(parseMessagingChannelInput({ name: 'X' }, [], null).ok).toBe(false);
    expect(parseMessagingChannelInput({ kind: 'IN_APP', name: 'X' }, [], null).ok).toBe(false);
    expect(parseMessagingChannelInput({ kind: 'EMAIL', name: 'Support' }, [], null))
      .toEqual({ ok: true, input: { kind: 'EMAIL', name: 'Support', enabled: true, smtp: DEFAULT_EMAIL_SMTP, smtpPass: '', clearPassword: false } });
  });

  it('checks the name against every other channel', () => {
    expect(parseMessagingChannelInput({ kind: 'EMAIL', name: 'main sms' }, ['Main SMS'], null))
      .toEqual({ ok: false, error: 'Another channel already has this name.' });
  });

  it('validates push fields and keeps the kind of an existing channel', () => {
    const parsed = parseMessagingChannelInput({ name: 'Shop app', topicNamespace: 'shop', serviceAccountJson: ' ' }, [], 'PUSH');
    expect(parsed).toEqual({ ok: true, input: { kind: 'PUSH', name: 'Shop app', enabled: true, topicNamespace: 'shop', serviceAccountJson: '' } });
    expect(parseMessagingChannelInput({ name: 'X', topicNamespace: 'a b' }, [], 'PUSH').ok).toBe(false);
    expect(parseMessagingChannelInput({ kind: 'EMAIL', name: 'X' }, [], 'PUSH').ok).toBe(false);
  });

  it('parses an HTTP channel through the HTTP rules', () => {
    const parsed = parseMessagingChannelInput({ ...validInput, kind: 'HTTP' }, [], null);
    expect(parsed.ok && parsed.input.kind).toBe('HTTP');
  });
});
