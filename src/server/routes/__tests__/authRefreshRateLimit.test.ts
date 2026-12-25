import type { AddressInfo } from 'node:net';
import cookieParser from 'cookie-parser';
import express from 'express';
import jwt from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { REFRESH_COOKIE_NAME, getRefreshTokenSecret } from '../../constants/auth';
import type { AuthController } from '../../controllers/auth.controller';
import { CORE_PUBLIC_API_RULES, DEFAULT_API_RATE_LIMITS, findPublicApiRule } from '../../config/apiExposure';
import { mountAuthRoutes } from '../auth.routes';

const cookieFor = (userId: number) => `${REFRESH_COOKIE_NAME}=${jwt.sign(
  { sub: userId, email: 'a@example.com', role: 'STAFF', type: 'refresh', jti: `jti-${userId}` }, getRefreshTokenSecret(),
)}`;

describe('POST /api/auth/refresh (#327 L13)', () => {
  it('is limited per user, and not for visitors without a session', async () => {
    const answer: express.RequestHandler = (_req, res) => { res.json({ success: true }); };
    const controller = new Proxy({}, { get: () => answer }) as unknown as AuthController;
    const app = express();
    app.use(cookieParser());
    mountAuthRoutes(app, controller);
    const server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/auth/refresh`;
    const send = async (cookie?: string) => (await fetch(url, { method: 'POST', headers: cookie ? { cookie } : {} })).status;
    try {
      const own: number[] = [];
      const anonymous: number[] = [];
      for (let i = 0; i < 61; i += 1) {
        own.push(await send(cookieFor(41)));
        anonymous.push(await send());
      }
      expect(own.slice(0, 60).every((status) => status === 200)).toBe(true);
      expect(own[60]).toBe(429);
      expect(anonymous.every((status) => status === 200)).toBe(true);
      expect(await send(cookieFor(42))).toBe(200);
    } finally {
      server.close();
    }
  });

  it('has its own enforced group, and CSP reports are public', () => {
    expect(findPublicApiRule(CORE_PUBLIC_API_RULES, 'POST', '/auth/refresh')?.group).toBe('auth-refresh');
    expect(DEFAULT_API_RATE_LIMITS['auth-refresh'].mode).toBe('enforce');
    expect(findPublicApiRule(CORE_PUBLIC_API_RULES, 'POST', '/csp-report')?.group).toBe('diagnostics');
  });
});
