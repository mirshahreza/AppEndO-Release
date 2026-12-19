import { describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'express';
import express from 'express';
import { applyAuthSideEffects } from '../authCookies';
import { ACCESS_COOKIE_NAME, REFRESH_COOKIE_NAME } from '../../constants/auth';

describe('applyAuthSideEffects', () => {
  it('sets Secure=false on plain HTTP when APPENDO_COOKIE_SECURE is auto', () => {
    const res = {
      cookie: vi.fn(),
      clearCookie: vi.fn(),
    } as unknown as Response;

    const app = express();
    const req = { secure: false, headers: {}, app } as Request;

    applyAuthSideEffects(res, {
      cookies: { accessToken: 'a', refreshToken: 'r' },
    }, req);

    expect(res.cookie).toHaveBeenCalledTimes(2);
    const accessCall = vi.mocked(res.cookie).mock.calls.find((call) => call[0] === ACCESS_COOKIE_NAME);
    const refreshCall = vi.mocked(res.cookie).mock.calls.find((call) => call[0] === REFRESH_COOKIE_NAME);
    expect(accessCall?.[2]).toMatchObject({ secure: false, httpOnly: true, sameSite: 'lax' });
    expect(refreshCall?.[2]).toMatchObject({ secure: false, httpOnly: true, sameSite: 'strict' });
  });

  it('clears cookies with matching Secure flag', () => {
    const res = {
      cookie: vi.fn(),
      clearCookie: vi.fn(),
    } as unknown as Response;

    const req = { secure: false, headers: {}, app: express() } as Request;

    applyAuthSideEffects(res, { clearCookies: true }, req);

    expect(res.clearCookie).toHaveBeenCalledWith(ACCESS_COOKIE_NAME, expect.objectContaining({
      path: '/',
      secure: false,
      httpOnly: true,
      sameSite: 'lax',
    }));
    expect(res.clearCookie).toHaveBeenCalledWith(REFRESH_COOKIE_NAME, expect.objectContaining({
      path: '/',
      secure: false,
    }));
  });
});