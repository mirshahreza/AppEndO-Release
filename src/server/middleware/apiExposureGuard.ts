/**
 * Front door for every `/api` request (issue #290).
 *
 * 1. Classifies the request as public or internal (src/server/config/apiExposure.ts).
 * 2. Internal: needs a valid session; anonymous callers get the same 401 as `requireAuth`.
 *    A few sensitive internal actions (casting a vote, staff SMS sends) also get a per-user limit.
 * 3. Public: fixed-window rate limit per client IP, plus per signed-in user or per API key.
 *    Over the limit → 429 with Retry-After, and one log line per key and window.
 *
 * Counters live in this process. Each deploy slot (a/b) and each restart has its own counters,
 * so during a slot switch a client can briefly get up to twice the limit. nginx `limit_req`
 * (tools/appendo-cli/server/nginx-api-exposure*.conf) is the hard per-IP cap across slots.
 */
import { BlockList, isIP } from 'node:net';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { logger } from '../../core/logging/Logger';
import { ensurePackageServerModulesCurrent } from '../services/package-runtime/packageServerModuleRuntime.service';
import {
  DEFAULT_API_EXPOSURE_SETTINGS,
  findApiRule,
  findPublicApiRule,
  inferPublicApiGroup,
  parseApiExposureSettings,
  toApiRelativePath,
  type ApiExposure,
  type ApiExposureSettings,
  type ApiRateLimit,
  type ApiRateLimitGroup,
  type PublicApiRule,
  type RateLimitedInternalApiRule,
} from '../config/apiExposure';
import { clientIpBucket } from '../utils/clientIpBucket';
import { requestLogPath } from '../utils/requestLogPath';
import { requireAuth, tryAttachAuth } from './auth.middleware';

export const API_KEY_HEADER = 'x-appendo-api-key';

export type ApiExposureDecision = {
  exposure: ApiExposure;
  /** Rule id, or `dynamic:<source>` for labels that live in a package manifest or function. */
  ruleId: string | null;
  /** Rate-limit group; for internal requests only set when a rate-limited internal rule matched. */
  group: ApiRateLimitGroup | null;
  /** True for public server functions: they read an optional session like before. */
  attachOptionalAuth: boolean;
};

declare module 'express-serve-static-core' {
  interface Request {
    apiExposure?: ApiExposureDecision;
  }
}

export type ApiExposureRuleSet = {
  publicRules: readonly PublicApiRule[];
  rateLimitedInternalRules?: readonly RateLimitedInternalApiRule[];
};

/** Public labels that live outside the static rules (package API manifest, server functions). */
export type DynamicPublicApiResolver = {
  source: string;
  attachOptionalAuth: boolean;
  isPublic: (method: string, pathname: string) => boolean | Promise<boolean>;
};

const dynamicResolvers = new Map<string, DynamicPublicApiResolver>();

export function registerDynamicPublicApiResolver(resolver: DynamicPublicApiResolver): void {
  dynamicResolvers.set(resolver.source, resolver);
}

export function clearDynamicPublicApiResolversForTests(): void {
  dynamicResolvers.clear();
}

const PREFLIGHT_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;

/** Classify one request. Cached on `req` so the front guard and the session gate agree. */
export async function resolveApiExposure(req: Request, rules: ApiExposureRuleSet): Promise<ApiExposureDecision> {
  if (req.apiExposure) return req.apiExposure;
  // Enabled packages' server modules carry public rules of their own (#111): load them first.
  await ensurePackageServerModulesCurrent();
  const pathname = (req.originalUrl || req.url || '').split('?')[0] || '';
  const apiRelativePath = toApiRelativePath(pathname);
  let decision: ApiExposureDecision = { exposure: 'internal', ruleId: null, group: null, attachOptionalAuth: false };
  if (apiRelativePath !== null) {
    // An OPTIONS request is public when any method of that path is public (no 401 on a preflight).
    const methods = req.method.toUpperCase() === 'OPTIONS' ? ['OPTIONS', ...PREFLIGHT_METHODS] : [req.method];
    let rule: PublicApiRule | null = null;
    for (const method of methods) {
      rule = findPublicApiRule(rules.publicRules, method, apiRelativePath);
      if (rule) break;
    }
    if (rule) {
      decision = { exposure: 'public', ruleId: rule.id, group: rule.group, attachOptionalAuth: false };
    } else {
      let dynamicMatch = false;
      for (const resolver of dynamicResolvers.values()) {
        let isPublic = false;
        try {
          isPublic = await resolver.isPublic(req.method, pathname);
        } catch {
          isPublic = false;
        }
        if (isPublic) {
          dynamicMatch = true;
          decision = {
            exposure: 'public',
            ruleId: `dynamic:${resolver.source}`,
            group: inferPublicApiGroup(apiRelativePath),
            attachOptionalAuth: resolver.attachOptionalAuth,
          };
          break;
        }
      }
      if (!dynamicMatch) {
        const internal = findApiRule(rules.rateLimitedInternalRules ?? [], req.method, apiRelativePath);
        if (internal) decision = { exposure: 'internal', ruleId: internal.id, group: internal.group, attachOptionalAuth: false };
      }
    }
  }
  req.apiExposure = decision;
  return decision;
}

const normalizeIp = (raw: string | undefined | null): string | null => {
  if (!raw) return null;
  let value = raw.trim();
  if (value.startsWith('[') && value.includes(']')) value = value.slice(1, value.indexOf(']'));
  if (value.toLowerCase().startsWith('::ffff:') && isIP(value.slice(7)) === 4) value = value.slice(7);
  return isIP(value) ? value : null;
};

export const buildIpBlockList = (entries: readonly string[]): BlockList => {
  const list = new BlockList();
  for (const entry of entries) {
    const [address, prefixRaw] = entry.split('/');
    const ip = normalizeIp(address);
    if (!ip) continue;
    const type = isIP(ip) === 6 ? 'ipv6' : 'ipv4';
    if (prefixRaw !== undefined) {
      const prefix = Number(prefixRaw);
      if (Number.isInteger(prefix) && prefix >= 0 && prefix <= (type === 'ipv6' ? 128 : 32)) {
        list.addSubnet(ip, prefix, type);
      }
      continue;
    }
    list.addAddress(ip, type);
  }
  return list;
};

const inList = (list: BlockList, ip: string | null): boolean => {
  if (!ip) return false;
  return list.check(ip, isIP(ip) === 6 ? 'ipv6' : 'ipv4');
};

export type ClientIpResult = { ip: string | null; behindProxyWithoutHeader: boolean };

/**
 * Real client IP. Forwarding headers count only when the TCP peer is a trusted proxy (local
 * nginx): the rightmost X-Forwarded-For entry that is not a trusted proxy, else X-Real-IP.
 * A trusted proxy that sends neither header leaves the IP unknown.
 */
export function resolveClientIp(req: Request, trustedProxies: BlockList): ClientIpResult {
  const peer = normalizeIp(req.socket?.remoteAddress);
  if (!peer || !inList(trustedProxies, peer)) return { ip: peer, behindProxyWithoutHeader: false };
  const forwarded = req.headers['x-forwarded-for'];
  const chain = (Array.isArray(forwarded) ? forwarded.join(',') : forwarded || '')
    .split(',')
    .map((part) => normalizeIp(part))
    .filter((part): part is string => part !== null);
  for (let index = chain.length - 1; index >= 0; index -= 1) {
    if (!inList(trustedProxies, chain[index])) return { ip: chain[index], behindProxyWithoutHeader: false };
  }
  const realIp = normalizeIp(String(req.headers['x-real-ip'] || ''));
  if (realIp && !inList(trustedProxies, realIp)) return { ip: realIp, behindProxyWithoutHeader: false };
  if (chain.length > 0) return { ip: chain[0], behindProxyWithoutHeader: false };
  if (realIp) return { ip: realIp, behindProxyWithoutHeader: false };
  return { ip: null, behindProxyWithoutHeader: true };
}

type Bucket = { count: number; windowStartMs: number; windowMs: number; logged: boolean };

export type CounterHit = { allowed: boolean; remaining: number; retryAfterSeconds: number; firstRejection: boolean };

export class FixedWindowCounter {
  private readonly buckets = new Map<string, Bucket>();

  constructor(private readonly now: () => number = Date.now) {}

  /** Count one hit; returns whether it is within the limit and seconds until the window resets. */
  hit(key: string, limit: number, windowSeconds: number): CounterHit {
    const nowMs = this.now();
    const windowMs = windowSeconds * 1000;
    let bucket = this.buckets.get(key);
    if (!bucket || nowMs - bucket.windowStartMs >= bucket.windowMs) {
      bucket = { count: 0, windowStartMs: nowMs, windowMs, logged: false };
      this.buckets.set(key, bucket);
    }
    bucket.count += 1;
    const retryAfterSeconds = Math.max(1, Math.ceil((bucket.windowStartMs + bucket.windowMs - nowMs) / 1000));
    if (bucket.count <= limit) {
      return { allowed: true, remaining: limit - bucket.count, retryAfterSeconds, firstRejection: false };
    }
    const firstRejection = !bucket.logged;
    bucket.logged = true;
    return { allowed: false, remaining: 0, retryAfterSeconds, firstRejection };
  }

  sweep(): void {
    const nowMs = this.now();
    for (const [key, bucket] of this.buckets) {
      if (nowMs - bucket.windowStartMs >= bucket.windowMs) this.buckets.delete(key);
    }
  }

  get size(): number {
    return this.buckets.size;
  }
}

type PreparedSettings = {
  settings: ApiExposureSettings;
  trustedProxies: BlockList;
  trustedIps: BlockList;
  apiKeys: Array<{ name: string; digest: Buffer; ips: BlockList | null }>;
};

const prepare = (settings: ApiExposureSettings): PreparedSettings => ({
  settings,
  trustedProxies: buildIpBlockList(settings.trustedProxies),
  trustedIps: buildIpBlockList(settings.trustedIps),
  apiKeys: settings.apiKeys.map((key) => ({
    name: key.name,
    digest: Buffer.from(key.sha256, 'hex'),
    ips: key.ips.length > 0 ? buildIpBlockList(key.ips) : null,
  })),
});

const matchApiKey = (req: Request, prepared: PreparedSettings, clientIp: string | null): string | null => {
  const header = req.headers[API_KEY_HEADER];
  const presented = Array.isArray(header) ? header[0] : header;
  if (!presented || prepared.apiKeys.length === 0) return null;
  const digest = createHash('sha256').update(presented.trim()).digest();
  for (const key of prepared.apiKeys) {
    if (key.digest.length === digest.length && timingSafeEqual(key.digest, digest)) {
      if (key.ips && !inList(key.ips, clientIp)) return null;
      return key.name;
    }
  }
  return null;
};

/** Signed-in user id for per-user limits, without attaching auth to the real request. */
const peekUserId = (req: Request): number | null => {
  if (req.auth?.userId) return req.auth.userId;
  const probe = Object.create(req) as Request;
  return tryAttachAuth(probe) ? probe.auth?.userId ?? null : null;
};

type EffectiveMode = 'enforce' | 'report' | 'off';

const effectiveMode = (globalMode: EffectiveMode, limitMode: EffectiveMode): EffectiveMode => {
  if (globalMode === 'off' || limitMode === 'off') return 'off';
  if (globalMode === 'report' || limitMode === 'report') return 'report';
  return 'enforce';
};

export type ApiExposureGuardOptions = {
  rules: ApiExposureRuleSet;
  /** Returns the raw `apiExposure` settings block; read again every `reloadMs`. */
  readSettings?: () => unknown;
  reloadMs?: number;
  now?: () => number;
};

export function createApiExposureGuard(options: ApiExposureGuardOptions) {
  const now = options.now ?? Date.now;
  const reloadMs = options.reloadMs ?? 30_000;
  const counter = new FixedWindowCounter(now);
  let prepared = prepare(DEFAULT_API_EXPOSURE_SETTINGS);
  let loadedAt = Number.NEGATIVE_INFINITY;
  let warnedNoForwardedHeader = false;
  let lastSweep = now();

  const current = (): PreparedSettings => {
    const nowMs = now();
    if (options.readSettings && nowMs - loadedAt >= reloadMs) {
      loadedAt = nowMs;
      try {
        prepared = prepare(parseApiExposureSettings(options.readSettings()));
      } catch {
        // Keep the last good settings.
      }
    }
    if (nowMs - lastSweep >= 60_000) {
      lastSweep = nowMs;
      counter.sweep();
    }
    return prepared;
  };

  const limitFor = (settings: ApiExposureSettings, decision: ApiExposureDecision, group: ApiRateLimitGroup): ApiRateLimit => (
    (decision.ruleId ? settings.rateLimit.rules[decision.ruleId] : undefined) ?? settings.rateLimit.groups[group]
  );

  /** Count the request against each key; answers 429 and returns true when it was rejected. */
  const applyLimits = (
    req: Request,
    res: Response,
    input: {
      decision: ApiExposureDecision;
      group: ApiRateLimitGroup;
      limit: ApiRateLimit;
      mode: 'enforce' | 'report';
      keys: Array<{ kind: string; key: string; limit: number }>;
      ip: string | null;
    },
  ): boolean => {
    let tightest: CounterHit | null = null;
    for (const { kind, key, limit } of input.keys) {
      const result = counter.hit(key, limit, input.limit.windowSeconds);
      if (!tightest || result.remaining < tightest.remaining) tightest = result;
      if (result.allowed) continue;
      if (result.firstRejection) {
        logger.warn('ApiExposure', `Rate limit ${input.mode === 'enforce' ? 'rejected' : 'exceeded (report only)'}: ${req.method} ${requestLogPath(req.originalUrl || '')}`, {
          group: input.group,
          rule: input.decision.ruleId,
          exposure: input.decision.exposure,
          keyKind: kind,
          ip: input.ip,
          limit,
          windowSeconds: input.limit.windowSeconds,
          requestId: req.requestId,
        });
      }
      if (input.mode !== 'enforce') continue;
      res.setHeader('Retry-After', String(result.retryAfterSeconds));
      res.setHeader('RateLimit-Limit', String(limit));
      res.setHeader('RateLimit-Remaining', '0');
      res.setHeader('RateLimit-Reset', String(result.retryAfterSeconds));
      res.status(429).json({ success: false, error: 'Too many requests. Please try again later.', code: 'RATE_LIMITED' });
      return true;
    }
    if (tightest && input.mode === 'enforce' && !res.headersSent) {
      res.setHeader('RateLimit-Limit', String(input.limit.limit));
      res.setHeader('RateLimit-Remaining', String(Math.max(0, tightest.remaining)));
      res.setHeader('RateLimit-Reset', String(tightest.retryAfterSeconds));
    }
    return false;
  };

  const limitInternal = (req: Request, res: Response, next: NextFunction, decision: ApiExposureDecision): void => {
    const group = decision.group;
    const userId = req.auth?.userId ?? null;
    if (!group || userId === null) {
      next();
      return;
    }
    const { settings } = current();
    const limit = limitFor(settings, decision, group);
    const mode = effectiveMode(settings.rateLimit.mode, limit.mode);
    if (mode === 'off') {
      next();
      return;
    }
    const keys = [{ kind: 'user', key: `${group}:user:${userId}`, limit: limit.limit }];
    if (applyLimits(req, res, { decision, group, limit, mode, keys, ip: null })) return;
    next();
  };

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const decision = await resolveApiExposure(req, options.rules);
    if (decision.exposure === 'internal') {
      requireAuth(req, res, () => limitInternal(req, res, next, decision));
      return;
    }

    const { settings, trustedProxies, trustedIps } = current();
    const group = decision.group ?? 'public-function';
    const limit = limitFor(settings, decision, group);
    const mode = effectiveMode(settings.rateLimit.mode, limit.mode);
    if (mode === 'off') {
      next();
      return;
    }
    const client = resolveClientIp(req, trustedProxies);
    if (client.behindProxyWithoutHeader && !warnedNoForwardedHeader) {
      warnedNoForwardedHeader = true;
      logger.warn('ApiExposure', 'Requests arrive from the local proxy without X-Forwarded-For or X-Real-IP. Per-IP API limits fall back to one shared bucket per group until nginx sends them (docs/standards/api-exposure.md).');
    }
    if (inList(trustedIps, client.ip)) {
      next();
      return;
    }

    const keys: Array<{ kind: string; key: string; limit: number }> = [];
    const apiKeyName = matchApiKey(req, prepared, client.ip);
    if (apiKeyName) {
      keys.push({ kind: 'api-key', key: `${group}:key:${apiKeyName}`, limit: limit.limit });
    } else {
      if (client.ip) {
        keys.push({ kind: 'ip', key: `${group}:ip:${clientIpBucket(client.ip)}`, limit: limit.limit });
      } else if (client.behindProxyWithoutHeader) {
        keys.push({
          kind: 'unknown-ip',
          key: `${group}:unknown-ip`,
          limit: limit.limit * settings.rateLimit.unknownIpLimitMultiplier,
        });
      }
      const userId = peekUserId(req);
      if (userId !== null) keys.push({ kind: 'user', key: `${group}:user:${userId}`, limit: limit.limit });
    }

    if (applyLimits(req, res, { decision, group, limit, mode, keys, ip: client.ip })) return;
    next();
  };
}

export type ApiExposureRequestStatus = {
  /** TCP peer of this request (the local nginx in production). */
  peerAddress: string | null;
  /** The peer is a trusted proxy, so forwarding headers are read. */
  viaTrustedProxy: boolean;
  forwardedForPresent: boolean;
  realIpPresent: boolean;
  /** Client IP the rate limits key on; null when a trusted proxy forwarded none. */
  clientIp: string | null;
  /** The client IP is in `trustedIps` (rate limits skipped). */
  clientIpTrusted: boolean;
};

/**
 * proxy-ok: a trusted proxy (nginx) sent the client IP.
 * proxy-no-ip: a trusted proxy sent no X-Forwarded-For / X-Real-IP, so callers share one bucket.
 * direct: the request reached the app without a trusted proxy in front.
 */
export type ApiExposureProxyVerdict = 'proxy-ok' | 'proxy-no-ip' | 'direct';

export type ApiExposureStatus = {
  verdict: ApiExposureProxyVerdict;
  request: ApiExposureRequestStatus;
  settings: {
    mode: ApiExposureSettings['rateLimit']['mode'];
    unknownIpLimitMultiplier: number;
    groups: Array<{ group: ApiRateLimitGroup; limit: number; windowSeconds: number; mode: ApiRateLimit['mode'] }>;
    ruleOverrideCount: number;
    trustedProxies: string[];
    trustedIpCount: number;
    apiKeyCount: number;
  };
};

/** What the guard sees for this request and which limits apply (Settings → Production guide). */
export function describeApiExposure(req: Request, rawSettings: unknown): ApiExposureStatus {
  const settings = parseApiExposureSettings(rawSettings);
  const prepared = prepare(settings);
  const peer = normalizeIp(req.socket?.remoteAddress);
  const client = resolveClientIp(req, prepared.trustedProxies);
  const viaTrustedProxy = inList(prepared.trustedProxies, peer);
  return {
    verdict: !viaTrustedProxy ? 'direct' : client.ip ? 'proxy-ok' : 'proxy-no-ip',
    request: {
      peerAddress: peer,
      viaTrustedProxy,
      forwardedForPresent: Boolean(req.headers['x-forwarded-for']),
      realIpPresent: Boolean(req.headers['x-real-ip']),
      clientIp: client.ip,
      clientIpTrusted: inList(prepared.trustedIps, client.ip),
    },
    settings: {
      mode: settings.rateLimit.mode,
      unknownIpLimitMultiplier: settings.rateLimit.unknownIpLimitMultiplier,
      groups: (Object.keys(settings.rateLimit.groups) as ApiRateLimitGroup[]).map((group) => ({ group, ...settings.rateLimit.groups[group] })),
      ruleOverrideCount: Object.keys(settings.rateLimit.rules).length,
      trustedProxies: settings.trustedProxies,
      trustedIpCount: settings.trustedIps.length,
      apiKeyCount: settings.apiKeys.length,
    },
  };
}
