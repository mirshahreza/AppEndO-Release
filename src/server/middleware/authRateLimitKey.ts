import type { Request } from 'express';
import { clientIpBucket } from '../utils/clientIpBucket';

/**
 * SEC-2-1 — `req.ip` honors X-Forwarded-For only from the loopback proxy (`trust proxy` is
 * `loopback`, see createApp), so a client cannot spoof its key by sending the header itself.
 * All addresses of one IPv6 /64 share a key (#327, L13).
 */
export const resolveAuthRateLimitKey = (req: Request): string => (
  clientIpBucket(req.ip || req.socket.remoteAddress)
);
