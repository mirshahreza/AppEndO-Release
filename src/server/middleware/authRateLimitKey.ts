import type { Request } from 'express';

/**
 * SEC-2-1 — `req.ip` honors X-Forwarded-For only from the loopback proxy (`trust proxy` is
 * `loopback`, see createApp), so a client cannot spoof its key by sending the header itself.
 */
export const resolveAuthRateLimitKey = (req: Request): string => (
  req.ip || req.socket.remoteAddress || 'unknown'
);
