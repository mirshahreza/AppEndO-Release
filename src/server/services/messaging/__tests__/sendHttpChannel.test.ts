import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { describe, expect, it, vi } from 'vitest';

import type { HttpChannelConfig } from '../../../../shared/api/contracts/messaging/types';
import { buildHttpChannelRequest, sendHttpChannel, type HttpChannelMessage } from '../sendHttpChannel';

const channel = (overrides: Partial<HttpChannelConfig> = {}): HttpChannelConfig => ({
  kind: 'HTTP',
  key: 'abcd1234',
  name: 'Main SMS',
  enabled: true,
  method: 'POST',
  // A public IP literal: the SSRF check needs no DNS lookup.
  urlTemplate: 'https://93.184.216.34/v1/{secret.apiKey}/send',
  headers: [{ name: 'Authorization', valueTemplate: 'Bearer {secret.apiKey}' }],
  bodyFormat: 'json',
  bodyTemplate: '{"to":"{recipient.mobile}","text":"{body}"}',
  recipientField: 'mobile',
  success: { jsonPath: '', equals: '' },
  timeoutMs: 5000,
  secretNames: ['apiKey'],
  lastTest: null,
  ...overrides,
});

const message: HttpChannelMessage = {
  recipient: { id: '7', username: 'ali', email: 'ali@example.test', mobile: '09121234567' },
  title: 'Hi',
  body: 'Line "one"',
  href: '',
};

const secrets = { apiKey: 'sk-secret' };

const respond = (status: number, body: string) => vi.fn(async () => new Response(body, { status }));

describe('buildHttpChannelRequest', () => {
  it('builds a JSON POST with escaped values and secrets', () => {
    const built = buildHttpChannelRequest(channel(), message, secrets);
    expect(built.url).toBe('https://93.184.216.34/v1/sk-secret/send');
    expect(built.init.body).toBe('{"to":"09121234567","text":"Line \\"one\\""}');
    const headers = built.init.headers as Headers;
    expect(headers.get('authorization')).toBe('Bearer sk-secret');
    expect(headers.get('content-type')).toBe('application/json');
  });

  it('builds a form body and a GET URL', () => {
    const form = buildHttpChannelRequest(channel({ bodyFormat: 'form', bodyTemplate: 'to={recipient.mobile}&m={body}' }), message, secrets);
    expect(form.init.body).toBe('to=09121234567&m=Line%20%22one%22');
    const get = buildHttpChannelRequest(channel({ method: 'GET', urlTemplate: 'https://93.184.216.34/send?to={recipient.mobile}&m={body}' }), message, secrets);
    expect(get.url).toBe('https://93.184.216.34/send?to=09121234567&m=Line%20%22one%22');
    expect(get.init.body).toBeUndefined();
  });

  it('refuses a missing secret value', () => {
    expect(() => buildHttpChannelRequest(channel(), message, {})).toThrow('Secret "apiKey" has no value.');
  });
});

describe('sendHttpChannel', () => {
  it('succeeds on 2xx and hides secrets in the response', async () => {
    const fetchImpl = respond(200, '{"echo":"sk-secret"}');
    const result = await sendHttpChannel(channel(), message, secrets, { force: true, fetchImpl });
    expect(result.ok).toBe(true);
    expect(result.status).toBe(200);
    expect(result.responseSnippet).toBe('{"echo":"***"}');
    expect(fetchImpl).toHaveBeenCalledOnce();
  });

  it('checks the success field in the response', async () => {
    const rule = { success: { jsonPath: 'return.status', equals: '200' } };
    const ok = await sendHttpChannel(channel(rule), message, secrets, { force: true, fetchImpl: respond(200, '{"return":{"status":200}}') });
    expect(ok.ok).toBe(true);
    const failed = await sendHttpChannel(channel(rule), message, secrets, { force: true, fetchImpl: respond(200, '{"return":{"status":418}}') });
    expect(failed.ok).toBe(false);
    expect(failed.error).toContain('is "418", not "200"');
  });

  it('fails on a non-2xx status', async () => {
    const result = await sendHttpChannel(channel(), message, secrets, { force: true, fetchImpl: respond(500, 'boom') });
    expect(result).toMatchObject({ ok: false, status: 500, responseSnippet: 'boom' });
  });

  it('stops reading an endless response', async () => {
    let sent = 0;
    const endless = new ReadableStream<Uint8Array>({ pull: (stream) => { sent += 1; stream.enqueue(new Uint8Array(100_000).fill(120)); } });
    const result = await sendHttpChannel(channel(), message, secrets, { force: true, fetchImpl: async () => new Response(endless) });
    expect(result.ok).toBe(true);
    expect(sent).toBeLessThan(10);
  });

  it('refuses a private address', async () => {
    const fetchImpl = respond(200, '');
    const result = await sendHttpChannel(channel({ urlTemplate: 'http://127.0.0.1/send' }), message, secrets, { force: true, fetchImpl });
    expect(result.ok).toBe(false);
    expect(result.error).toContain('not allowed');
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('writes to the outbox in development mode instead of sending', async () => {
    const outboxPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'msg-outbox-')), 'outbox.ndjson');
    const fetchImpl = respond(200, '');
    const result = await sendHttpChannel(channel(), message, secrets, { outboxPath, fetchImpl });
    expect(result.ok).toBe(true);
    expect(fetchImpl).not.toHaveBeenCalled();
    const line = JSON.parse(fs.readFileSync(outboxPath, 'utf8').trim()) as Record<string, unknown>;
    expect(line).toMatchObject({ channel: 'abcd1234', name: 'Main SMS', url: 'https://93.184.216.34/v1/***/send' });
  });
});

describe('sendHttpChannel with outbound messages off', () => {
  it('never sends, even a forced test', async () => {
    vi.stubEnv('APPENDO_OUTBOUND_MESSAGES', '0');
    try {
      const outboxPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'msg-outbox-')), 'outbox.ndjson');
      const fetchImpl = respond(200, '');
      const result = await sendHttpChannel(channel(), message, secrets, { force: true, outboxPath, fetchImpl });
      expect(result.ok).toBe(false);
      expect(result.error).toContain('APPENDO_OUTBOUND_MESSAGES=0');
      expect(fetchImpl).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
