import type { Express } from 'express';
import type { PublicApiRule, RateLimitedInternalApiRule } from '../config/apiExposure';

/**
 * Extension point through which a product vertical (private-vertical, optional-product) plugs into the server
 * boot. Core boot code calls these hooks and never imports a vertical directly
 * (docs/architecture/vertical-boundaries.md). Every hook is optional, and core works with an
 * empty module list.
 */
export type ServerVerticalModule = {
  id: string;
  /**
   * Endpoints (relative to `/api`) this vertical serves without a session, with their rate-limit
   * group. Everything else the vertical mounts is internal (issue #290, docs/standards/api-exposure.md).
   */
  publicApiRules?: readonly PublicApiRule[];
  /** Internal endpoints of this vertical that also get a per-user rate limit (SMS sends, …). */
  rateLimitedInternalApiRules?: readonly RateLimitedInternalApiRule[];
  /** Mounts the vertical's API routes on the full runtime. */
  mountRoutes?: (app: Express) => Promise<void>;
  /** Background work once control-plane reference data and caches are loaded. Must not block. */
  afterControlPlaneBootData?: (ctx: { provider: string }) => void;
  /**
   * Boot initialize step. Return true when the vertical took over the platform runtime-config
   * refresh for this boot; core refreshes it when no module did.
   */
  onBootstrapInitialize?: () => Promise<boolean>;
  /** Runs right after the server accepts traffic, before the deferred warmup. Must not block. */
  afterListen?: () => void;
  /** Deferred warmup, before core refreshes the platform runtime config. */
  onDeferredWarmup?: () => Promise<void>;
  /** Deferred warmup, after core refreshed the runtime config and boot payload cache. */
  afterDeferredWarmup?: () => Promise<void>;
  /**
   * Runs before a user deletes their own account (`DELETE /api/auth/account`). Return a refusal
   * to stop the deletion: `message` is the English API error, `errorKey` the translation key the
   * client shows. Return null to let core go on.
   */
  beforeSelfDeleteAccount?: (ctx: { userId: number }) => Promise<SelfDeleteAccountRefusal | null>;
};

export type SelfDeleteAccountRefusal = { message: string; errorKey: string };
