import express from 'express';
import { describe, expect, it } from 'vitest';
import type { Request } from 'express';
import {
  parseAuthCookieSecureMode,
  resolveAuthCookieSecureFlag,
  resolveRequestUsesHttps,
} from '../authCookieSecure';

const mockReq = (parts: Partial<Request> & { trustProxy?: unknown } = {}): Request => {
  const app = express();
  if (parts.trustProxy !== undefined) {
    app.set('trust proxy', parts.trustProxy);
  }
  return {
    secure: parts.secure ?? false,
    headers: parts.headers ?? {},
    app,
  } as Request;
};

describe('parseAuthCookieSecureMode', () => {
  it('defaults to auto', () => {
    expect(parseAuthCookieSecureMode(undefined)).toBe('auto');
    expect(parseAuthCookieSecureMode('')).toBe('auto');
    expect(parseAuthCookieSecureMode('auto')).toBe('auto');
  });

  it('parses true and false', () => {
    expect(parseAuthCookieSecureMode('true')).toBe('true');
    expect(parseAuthCookieSecureMode('1')).toBe('true');
    expect(parseAuthCookieSecureMode('false')).toBe('false');
    expect(parseAuthCookieSecureMode('0')).toBe('false');
  });
});

describe('resolveRequestUsesHttps', () => {
  it('returns true when req.secure is set', () => {
    expect(resolveRequestUsesHttps(mockReq({ secure: true }))).toBe(true);
  });

  it('reads X-Forwarded-Proto only when trust proxy is enabled', () => {
    const withoutTrust = mockReq({
      headers: { 'x-forwarded-proto': 'https' },
    });
    expect(resolveRequestUsesHttps(withoutTrust)).toBe(false);

    const withTrust = mockReq({
      trustProxy: true,
      headers: { 'x-forwarded-proto': 'https,http' },
    });
    expect(resolveRequestUsesHttps(withTrust)).toBe(true);
  });
});

describe('resolveAuthCookieSecureFlag', () => {
  it('honors explicit env modes', () => {
    const httpReq = mockReq({ secure: false });
    expect(resolveAuthCookieSecureFlag(httpReq, 'true')).toBe(true);
    expect(resolveAuthCookieSecureFlag(httpReq, 'false')).toBe(false);
  });

  it('uses request HTTPS detection in auto mode', () => {
    expect(resolveAuthCookieSecureFlag(mockReq({ secure: false }), 'auto')).toBe(false);
    expect(resolveAuthCookieSecureFlag(mockReq({ secure: true }), 'auto')).toBe(true);
  });
});