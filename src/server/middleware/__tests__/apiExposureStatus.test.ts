import fs from 'node:fs';
import path from 'node:path';
import type { Request } from 'express';
import { describe, expect, it } from 'vitest';
import { describeApiExposure } from '../apiExposureGuard';
import {
  NGINX_API_EXPOSURE_HTTP_SNIPPET,
  NGINX_API_EXPOSURE_SERVER_SNIPPET,
} from '../../../shared/api/contracts/settings/nginxApiExposureSnippets';

const fakeRequest = (peer: string, headers: Record<string, string> = {}) =>
  ({ socket: { remoteAddress: peer }, headers }) as unknown as Request;

describe('describeApiExposure (Settings → Production guide)', () => {
  it('reads the client IP that local nginx forwards', () => {
    const status = describeApiExposure(fakeRequest('127.0.0.1', { 'x-forwarded-for': '198.51.100.7' }), undefined);
    expect(status.request).toMatchObject({
      peerAddress: '127.0.0.1',
      viaTrustedProxy: true,
      forwardedForPresent: true,
      realIpPresent: false,
      clientIp: '198.51.100.7',
      clientIpTrusted: false,
    });
    expect(status.verdict).toBe('proxy-ok');
  });

  it('flags a local proxy that sends no client IP', () => {
    const status = describeApiExposure(fakeRequest('::1'), undefined);
    expect(status.request.clientIp).toBeNull();
    expect(status.verdict).toBe('proxy-no-ip');
  });

  it('flags a direct connection and ignores its forwarding headers', () => {
    const status = describeApiExposure(fakeRequest('203.0.113.5', { 'x-forwarded-for': '10.0.0.1' }), undefined);
    expect(status.request).toMatchObject({ viaTrustedProxy: false, clientIp: '203.0.113.5' });
    expect(status.verdict).toBe('direct');
  });

  it('reports settings without exposing API key hashes', () => {
    const status = describeApiExposure(fakeRequest('127.0.0.1', { 'x-real-ip': '203.0.113.10' }), {
      rateLimit: { mode: 'report', rules: { 'core.auth.login': { mode: 'off' } } },
      trustedIps: ['203.0.113.10'],
      apiKeys: [{ name: 'other', sha256: 'a'.repeat(64) }],
    });
    expect(status.request.clientIpTrusted).toBe(true);
    expect(status.settings).toMatchObject({ mode: 'report', ruleOverrideCount: 1, trustedIpCount: 1, apiKeyCount: 1 });
    expect(status.settings.groups.find((row) => row.group === 'auth-login')).toMatchObject({ limit: 20, windowSeconds: 60 });
    expect(JSON.stringify(status)).not.toContain('a'.repeat(64));
  });
});

describe('nginx snippets shown in Settings → Production guide', () => {
  const read = (name: string) => fs.readFileSync(path.resolve(__dirname, '../../../../tools/appendo-cli/server', name), 'utf8');
  it('match the files that ship with each release', () => {
    expect(NGINX_API_EXPOSURE_HTTP_SNIPPET).toBe(read('nginx-api-exposure-http.conf'));
    expect(NGINX_API_EXPOSURE_SERVER_SNIPPET).toBe(read('nginx-api-exposure.conf'));
  });
});
