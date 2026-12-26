/**
 * API exposure registry (issue #290).
 *
 * Every `/api` endpoint is either:
 * - `internal`: only for the panel and other signed-in sessions. An anonymous caller gets 401.
 * - `public`: reachable without a session (portals, login pages, webhooks, external systems).
 *   Public endpoints are rate limited per client IP, plus per signed-in user or per API key.
 *
 * An endpoint is public only when a rule below (or a vertical's `publicApiRules`, a package API
 * manifest entry with `auth: "public"`, or a server function whose access control is public)
 * says so. Anything else, including every new endpoint, is internal.
 *
 * Shard: docs/standards/api-exposure.md. Keep this file the one place the core list lives.
 */
import { isAnonymousPackageUiApiPath } from '../../core/packages/packagePublicUiAccess';

export type ApiExposure = 'public' | 'internal';

export type ApiHttpMethod = 'GET' | 'HEAD' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'OPTIONS';

/** Rate-limit groups. Each has its own configurable limit (see DEFAULT_API_RATE_LIMITS). */
export const API_RATE_LIMIT_GROUPS = [
  'auth-login',
  'auth-signup',
  'auth-password',
  'auth-code',
  'auth-session',
  'auth-refresh',
  'portal-lookup',
  'portal-signup',
  'portal-qr-export',
  'portal-write',
  'portal-read',
  'panel-bootstrap',
  'public-read',
  'media',
  'diagnostics',
  'install',
  'infra',
  'webhook',
  'external-api',
  'public-function',
  'staff-sms',
] as const;

export type ApiRateLimitGroup = (typeof API_RATE_LIMIT_GROUPS)[number];

/** Who needs the endpoint without a session. Documentation only; it does not change behavior. */
export type ApiPublicConsumer =
  | 'panel-login'
  | 'portal'
  | 'mobile-app'
  | 'public-site'
  | 'external-system'
  | 'webhook'
  | 'deploy-tooling'
  | 'install-wizard';

type ApiRouteMatcher = {
  id: string;
  /** HTTP methods, or '*' for every method. GET rules also match HEAD. */
  methods: readonly ApiHttpMethod[] | '*';
  /**
   * Path relative to `/api`. `:name` matches one segment; a trailing `/**` matches the path
   * itself and anything below it. Ignored when `test` is set.
   */
  path?: string;
  /** Custom matcher for paths a pattern cannot express. */
  test?: (apiRelativePath: string) => boolean;
  group: ApiRateLimitGroup;
  note: string;
};

export type PublicApiRule = ApiRouteMatcher & {
  consumers: readonly ApiPublicConsumer[];
};

/**
 * An internal endpoint that still gets a rate limit, keyed by the signed-in user (sensitive
 * actions such as casting a vote or sending an SMS). It stays internal: a session is required.
 */
export type RateLimitedInternalApiRule = ApiRouteMatcher;

/** `enforce` answers 429; `report` only logs; `off` skips counting. */
export type ApiRateLimitMode = 'enforce' | 'report' | 'off';

export type ApiRateLimit = { limit: number; windowSeconds: number; mode: ApiRateLimitMode };

/**
 * Default limits per group, per key (IP, user or API key) and per window. Strict groups are the
 * sensitive ones from #290 (login, signup, password reset, code sending).
 * private-vertical portal and mobile groups start in `report` (log only): many Iraqi mobile users share
 * one carrier-NAT IP, so per-IP enforcement there waits for real traffic numbers. The shell
 * bootstrap, media and session groups (also loaded by every portal visitor) start in `report` too.
 */
export const DEFAULT_API_RATE_LIMITS: Readonly<Record<ApiRateLimitGroup, ApiRateLimit>> = {
  'auth-login': { limit: 20, windowSeconds: 60, mode: 'enforce' },
  'auth-signup': { limit: 20, windowSeconds: 600, mode: 'enforce' },
  'auth-password': { limit: 5, windowSeconds: 900, mode: 'enforce' },
  'auth-code': { limit: 5, windowSeconds: 600, mode: 'enforce' },
  'auth-session': { limit: 120, windowSeconds: 60, mode: 'report' },
  // Per IP, so it has room for many people behind one address; the route adds a limit per user (#327, L13).
  'auth-refresh': { limit: 600, windowSeconds: 60, mode: 'enforce' },
  'portal-lookup': { limit: 10, windowSeconds: 60, mode: 'report' },
  'portal-signup': { limit: 20, windowSeconds: 600, mode: 'report' },
  // Member QR export (#360) was already enforced at 30/min per IP to slow member-id enumeration.
  'portal-qr-export': { limit: 30, windowSeconds: 60, mode: 'enforce' },
  'portal-write': { limit: 30, windowSeconds: 60, mode: 'report' },
  'portal-read': { limit: 300, windowSeconds: 60, mode: 'report' },
  'panel-bootstrap': { limit: 600, windowSeconds: 60, mode: 'report' },
  'public-read': { limit: 600, windowSeconds: 60, mode: 'enforce' },
  media: { limit: 1200, windowSeconds: 60, mode: 'report' },
  diagnostics: { limit: 30, windowSeconds: 60, mode: 'enforce' },
  install: { limit: 60, windowSeconds: 60, mode: 'enforce' },
  infra: { limit: 300, windowSeconds: 60, mode: 'enforce' },
  webhook: { limit: 120, windowSeconds: 60, mode: 'enforce' },
  'external-api': { limit: 300, windowSeconds: 60, mode: 'enforce' },
  'public-function': { limit: 120, windowSeconds: 60, mode: 'enforce' },
  // Staff-triggered SMS sends (internal, per user).
  'staff-sms': { limit: 60, windowSeconds: 600, mode: 'enforce' },
};

/** Core (platform) public endpoints. Order matters: the first matching rule wins. */
export const CORE_PUBLIC_API_RULES: readonly PublicApiRule[] = [
  // Deploy tooling and probes. /api/health stays reachable; /api/about is local-only in the nginx snippet.
  { id: 'core.health', methods: ['GET'], path: '/health', group: 'infra', consumers: ['deploy-tooling'], note: 'Liveness probe.' },
  { id: 'core.ready', methods: ['GET'], path: '/ready', group: 'infra', consumers: ['deploy-tooling'], note: 'Readiness probe used by the slot switch.' },
  { id: 'core.about', methods: ['GET'], path: '/about', group: 'infra', consumers: ['deploy-tooling'], note: 'Version for `appendo ps/status` (called on 127.0.0.1:<port>); local-only in nginx.' },

  // What the SPA needs before anyone signs in (login page, portal shell).
  { id: 'core.boot', methods: ['GET'], path: '/boot', group: 'panel-bootstrap', consumers: ['panel-login', 'portal'], note: 'Boot payload; optional session.' },
  { id: 'core.release-info', methods: ['GET'], path: '/release-info/**', group: 'panel-bootstrap', consumers: ['panel-login'], note: 'Version details of the About dialog; its package list only for ADMIN or DEVELOPER.' },
  { id: 'core.pwa-config', methods: ['GET'], path: '/pwa/config', group: 'panel-bootstrap', consumers: ['panel-login', 'portal', 'mobile-app'], note: 'PWA manifest data.' },
  { id: 'core.pwa-portal-name', methods: ['GET'], path: '/pwa/portal-name/:segment', group: 'panel-bootstrap', consumers: ['panel-login', 'portal', 'mobile-app'], note: 'Name of one enabled portal for the install prompt; never lists portals.' },
  { id: 'core.pwa-icon', methods: ['GET'], path: '/pwa/icons/:slot/file', group: 'media', consumers: ['panel-login', 'portal', 'mobile-app'], note: 'PWA icons.' },
  { id: 'core.runtime-config', methods: ['GET'], path: '/platform/runtime-config', group: 'panel-bootstrap', consumers: ['panel-login', 'portal'], note: 'Portal and shell routing config.' },
  { id: 'core.cultures', methods: ['GET'], path: '/platform/cultures', group: 'panel-bootstrap', consumers: ['panel-login', 'portal'], note: 'Language list.' },
  { id: 'core.culture-bundle', methods: ['GET'], path: '/platform/culture-translations/bundle/:bundleId', group: 'panel-bootstrap', consumers: ['panel-login', 'portal'], note: 'Translations.' },
  { id: 'core.dev-session', methods: ['GET'], path: '/dev-session', group: 'panel-bootstrap', consumers: ['panel-login'], note: 'Dev only; not mounted in production.' },
  { id: 'core.feedback-policy', methods: ['GET'], path: '/feedback/policy', group: 'panel-bootstrap', consumers: ['panel-login', 'portal'], note: 'Feedback button policy.' },
  { id: 'core.feedback-subjects', methods: ['GET'], path: '/feedback/subjects', group: 'panel-bootstrap', consumers: ['panel-login', 'portal'], note: 'Feedback subjects.' },
  { id: 'core.feedback-submit', methods: ['POST'], path: '/feedback', group: 'diagnostics', consumers: ['panel-login', 'portal'], note: 'Feedback without a session.' },
  { id: 'core.feedback-attachments', methods: ['POST'], path: '/feedback/attachments', group: 'diagnostics', consumers: ['panel-login', 'portal'], note: 'Feedback attachments without a session.' },
  { id: 'core.client-diagnostics', methods: ['POST'], path: '/client-diagnostics', group: 'diagnostics', consumers: ['panel-login', 'portal'], note: 'Freeze watchdog and page speed reports. Reading the reports (GET) is internal.' },
  { id: 'core.csp-report', methods: ['POST'], path: '/csp-report', group: 'diagnostics', consumers: ['panel-login', 'portal', 'public-site'], note: 'Content-Security-Policy violation reports; the browser sends them without a session.' },

  // First-run install wizard (the router refuses once install is complete).
  { id: 'core.install', methods: '*', path: '/install/**', group: 'install', consumers: ['install-wizard'], note: 'Install wizard; local-only in the nginx snippet.' },

  // Sign-in and account recovery. Sensitive groups get strict limits.
  { id: 'core.auth-login', methods: ['POST'], path: '/auth/login', group: 'auth-login', consumers: ['panel-login', 'portal', 'mobile-app'], note: 'Password login (may send a login code).' },
  { id: 'core.auth-register', methods: ['POST'], path: '/auth/register', group: 'auth-signup', consumers: ['panel-login'], note: 'Self sign-up.' },
  { id: 'core.auth-resend-verification', methods: ['POST'], path: '/auth/resend-verification', group: 'auth-code', consumers: ['panel-login'], note: 'Sends a verification email.' },
  { id: 'core.auth-verify-email', methods: ['GET', 'POST'], path: '/auth/verify-email', group: 'auth-code', consumers: ['panel-login'], note: 'Email verification link.' },
  { id: 'core.auth-forgot-password', methods: ['POST'], path: '/auth/forgot-password', group: 'auth-password', consumers: ['panel-login'], note: 'Sends a reset email or SMS.' },
  { id: 'core.auth-reset-password', methods: ['POST'], path: '/auth/reset-password', group: 'auth-password', consumers: ['panel-login'], note: 'Password reset.' },
  { id: 'core.auth-refresh', methods: ['POST'], path: '/auth/refresh', group: 'auth-refresh', consumers: ['panel-login', 'portal', 'mobile-app'], note: 'Refresh-cookie rotation.' },
  { id: 'core.auth-logout', methods: ['POST'], path: '/auth/logout', group: 'auth-session', consumers: ['panel-login', 'portal', 'mobile-app'], note: 'Logout (clears cookies).' },
  { id: 'core.auth-me', methods: ['GET'], path: '/auth/me', group: 'auth-session', consumers: ['panel-login', 'portal', 'mobile-app'], note: 'Current user; optional session.' },
  { id: 'core.auth-config', methods: ['GET'], path: '/auth/config', group: 'auth-session', consumers: ['panel-login'], note: 'Login page options.' },
  { id: 'core.auth-oauth', methods: ['GET'], path: '/auth/oauth/:providerId/:step', group: 'auth-login', consumers: ['panel-login'], note: 'OAuth start and callback.' },

  // External callers with their own credentials (checked by the route).
  { id: 'core.workflow-hooks', methods: '*', path: '/workflow-hooks/**', group: 'webhook', consumers: ['webhook'], note: 'Inbound webhooks; the URL secret is the credential.' },
  { id: 'core.mcp', methods: '*', path: '/mcp', group: 'external-api', consumers: ['external-system'], note: 'Inbound MCP; the key a user made for the program.' },

  // Installed package ZIP — anonymous package UI modules for the public site.
  { id: 'package.client-boot-modules', methods: ['GET'], path: '/packages/client-boot-modules', group: 'public-read', consumers: ['public-site', 'panel-login'], note: 'Which installed packages run client code at boot (#163); lists URLs only.' },
  { id: 'package.static-assets', methods: ['GET'], path: '/packages/:id/assets/:assetKey', group: 'public-read', consumers: ['public-site', 'panel-login'], note: 'Package images; the route asks for a session unless the manifest marks the asset public (#163).' },
  { id: 'package.public-ui', methods: ['GET'], test: isAnonymousPackageUiApiPath, group: 'public-read', consumers: ['public-site'], note: 'Package UI modules listed in the installed manifest public_ui_modules.' },
];

/** Core internal endpoints that also get a per-user rate limit. They stay internal. */
export const CORE_RATE_LIMITED_INTERNAL_API_RULES: readonly RateLimitedInternalApiRule[] = [];

const METHOD_ALIASES: Record<string, ApiHttpMethod> = { HEAD: 'GET' };

const compiledPathCache = new Map<string, RegExp>();

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Compile a rule path (`/a/:id/**`) to a RegExp over the `/api`-relative path. */
export function compileApiPathPattern(pattern: string): RegExp {
  const cached = compiledPathCache.get(pattern);
  if (cached) return cached;
  const segments = pattern.split('/').filter((segment) => segment.length > 0);
  let source = '';
  segments.forEach((segment, index) => {
    if (segment === '**' && index === segments.length - 1) {
      source += '(?:/.*)?';
      return;
    }
    source += segment.startsWith(':') ? '/[^/]+' : `/${escapeRegExp(segment)}`;
  });
  const compiled = new RegExp(`^${source || '/'}/?$`);
  compiledPathCache.set(pattern, compiled);
  return compiled;
}

const methodMatches = (rule: ApiRouteMatcher, method: string): boolean => {
  if (rule.methods === '*') return true;
  const upper = method.toUpperCase();
  const normalized = (METHOD_ALIASES[upper] ?? upper) as ApiHttpMethod;
  return rule.methods.includes(normalized) || rule.methods.includes(upper as ApiHttpMethod);
};

export function ruleMatches(rule: ApiRouteMatcher, method: string, apiRelativePath: string): boolean {
  if (!methodMatches(rule, method)) return false;
  if (rule.test) return rule.test(apiRelativePath);
  if (!rule.path) return false;
  return compileApiPathPattern(rule.path).test(apiRelativePath);
}

export function findApiRule<T extends ApiRouteMatcher>(
  rules: readonly T[],
  method: string,
  apiRelativePath: string,
): T | null {
  for (const rule of rules) {
    if (ruleMatches(rule, method, apiRelativePath)) return rule;
  }
  return null;
}

export const findPublicApiRule = (
  rules: readonly PublicApiRule[],
  method: string,
  apiRelativePath: string,
): PublicApiRule | null => findApiRule(rules, method, apiRelativePath);

/** `/api/x/y?z` → `/x/y`; anything outside `/api` → null. The `/api` prefix is case-insensitive like Express. */
export function toApiRelativePath(originalUrl: string): string | null {
  const pathname = (originalUrl || '').split('?')[0] || '';
  const prefix = pathname.slice(0, 5).toLowerCase();
  if (prefix !== '/api' && prefix !== '/api/') return null;
  // Not decoded: Express matches routes on the raw path too, so the two never disagree.
  return pathname.slice(4) || '/';
}

/**
 * Group for a public endpoint labeled outside this file (package API manifest, server function
 * access control). Sensitive words still get the strict groups.
 */
export function inferPublicApiGroup(apiRelativePath: string): ApiRateLimitGroup {
  const lower = apiRelativePath.toLowerCase();
  if (/(otp|sms|send-code|verification-code|verify-code)/.test(lower)) return 'auth-code';
  if (/(forgot-password|reset-password|password-reset)/.test(lower)) return 'auth-password';
  if (/(register|signup|sign-up|self-registration)/.test(lower)) return 'auth-signup';
  if (/(^|\/)(login|signin|sign-in)(\/|$)/.test(lower)) return 'auth-login';
  if (/(^|\/)health$/.test(lower)) return 'infra';
  return 'public-function';
}

export type ApiKeySetting = { name: string; sha256: string; ips: string[] };

export type ApiExposureSettings = {
  rateLimit: {
    /** Global switch: `off` disables every limit, `report` downgrades every group to log only. */
    mode: ApiRateLimitMode;
    groups: Record<ApiRateLimitGroup, ApiRateLimit>;
    /** Per-rule overrides by rule id (e.g. `core.auth-login`); they win over the group. */
    rules: Record<string, ApiRateLimit>;
    /**
     * When the local proxy forwards no client IP, all callers share one bucket per group with
     * `limit × unknownIpLimitMultiplier`, so a missing nginx header neither blocks everyone at
     * the per-IP limit nor removes the cap entirely.
     */
    unknownIpLimitMultiplier: number;
  };
  /** Peers whose X-Forwarded-For / X-Real-IP is trusted (the local nginx). */
  trustedProxies: string[];
  /** Client IPs or CIDRs that skip the public rate limits (other systems on a fixed IP). */
  trustedIps: string[];
  /** Optional API keys for other systems: sha256 hex of the key, optionally bound to IPs. */
  apiKeys: ApiKeySetting[];
};

const defaultGroups = (): Record<ApiRateLimitGroup, ApiRateLimit> => (
  Object.fromEntries(API_RATE_LIMIT_GROUPS.map((g) => [g, { ...DEFAULT_API_RATE_LIMITS[g] }])) as Record<ApiRateLimitGroup, ApiRateLimit>
);

export const DEFAULT_UNKNOWN_IP_LIMIT_MULTIPLIER = 20;

export const DEFAULT_API_EXPOSURE_SETTINGS: ApiExposureSettings = {
  rateLimit: { mode: 'enforce', groups: defaultGroups(), rules: {}, unknownIpLimitMultiplier: DEFAULT_UNKNOWN_IP_LIMIT_MULTIPLIER },
  trustedProxies: ['127.0.0.1', '::1'],
  trustedIps: [],
  apiKeys: [],
};

const asStringList = (value: unknown): string[] | null => (
  Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).map((item) => item.trim()) : null
);

const positiveInt = (value: unknown): number | null => {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : null;
};

const asMode = (value: unknown): ApiRateLimitMode | null => (
  value === 'enforce' || value === 'report' || value === 'off' ? value : null
);

const asObject = (value: unknown): Record<string, unknown> => (
  value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
);

const parseLimit = (raw: unknown, fallback: ApiRateLimit): ApiRateLimit => {
  const entry = asObject(raw);
  return {
    limit: positiveInt(entry.limit) ?? fallback.limit,
    windowSeconds: positiveInt(entry.windowSeconds) ?? fallback.windowSeconds,
    mode: asMode(entry.mode) ?? fallback.mode,
  };
};

const isGroup = (value: unknown): value is ApiRateLimitGroup => (
  typeof value === 'string' && (API_RATE_LIMIT_GROUPS as readonly string[]).includes(value)
);

/** Read the `apiExposure` block of settings.json; unknown or invalid values fall back to defaults. */
export function parseApiExposureSettings(raw: unknown): ApiExposureSettings {
  const block = asObject(raw);
  const rate = asObject(block.rateLimit);
  const groups = defaultGroups();
  const rawGroups = asObject(rate.groups);
  for (const group of API_RATE_LIMIT_GROUPS) {
    if (rawGroups[group] && typeof rawGroups[group] === 'object') {
      groups[group] = parseLimit(rawGroups[group], DEFAULT_API_RATE_LIMITS[group]);
    }
  }
  // A rule override starts from its group's limit (`group` names it; default public-function).
  const rules: Record<string, ApiRateLimit> = {};
  for (const [ruleId, value] of Object.entries(asObject(rate.rules))) {
    const entry = asObject(value);
    const base = groups[isGroup(entry.group) ? entry.group : 'public-function'];
    rules[ruleId] = parseLimit(entry, base);
  }
  const apiKeys = Array.isArray(block.apiKeys)
    ? block.apiKeys.flatMap((item) => {
      const { name, sha256, ips } = asObject(item);
      if (typeof name !== 'string' || !name.trim() || typeof sha256 !== 'string' || !/^[0-9a-f]{64}$/i.test(sha256.trim())) return [];
      return [{ name: name.trim(), sha256: sha256.trim().toLowerCase(), ips: asStringList(ips) ?? [] }];
    })
    : [];
  return {
    rateLimit: {
      mode: asMode(rate.mode) ?? 'enforce',
      groups,
      rules,
      unknownIpLimitMultiplier: positiveInt(rate.unknownIpLimitMultiplier) ?? DEFAULT_UNKNOWN_IP_LIMIT_MULTIPLIER,
    },
    trustedProxies: asStringList(block.trustedProxies) ?? [...DEFAULT_API_EXPOSURE_SETTINGS.trustedProxies],
    trustedIps: asStringList(block.trustedIps) ?? [],
    apiKeys,
  };
}
