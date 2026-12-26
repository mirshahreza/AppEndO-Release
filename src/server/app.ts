import express, { type Express, type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import fs from 'fs';
import path from 'path';
import type { Server } from 'http';
import { LogLevel, logger } from '../core/logging/Logger';
import { env } from './config/env';
import { assertJwtSecretsForBoot, usesDefaultJwtSecrets } from './config/authSecrets';
import { errorMiddleware } from './middleware/error.middleware';
import { createJsonBodyParserMiddleware, jsonBodyErrorMiddleware } from './middleware/jsonBodyParser.middleware';
import { securityHeadersMiddleware } from './middleware/securityHeaders.middleware';
import { csrfOriginGuardMiddleware } from './middleware/csrfOriginGuard.middleware';
import type { ListenHost } from './config/listenHost';
import { resolveRequestId } from './requestId';
import { recordEventRequestAls } from './domain/client-context/requestAls';
import { readAssistantDispatchMark } from './domain/client-context/assistantDispatchMark';
import { ALLOWED_EXTENSIONS as WORKSPACE_ASSET_EXTENSIONS } from './services/package/packageWorkspaceAssets.service';
import { requestLogPath } from './utils/requestLogPath';
import { verticalDbInstallBlockPromise } from './verticals/serverVerticalImportBridge';

/** From this duration on, a successful request keeps its details (headers, params, query, body) in the log. */
const SLOW_REQUEST_MS = 1000;

type BaseMiddlewareOptions = {
  resolveHttpMethodLogId: (req: Request) => string;
  sanitizeClientPayloadForLog: (payload: unknown) => {
    sanitized: unknown;
    stats: Record<string, number> | null;
  };
  /** The exposure guard: refuses a request to `/api` before its body is read (#327 R1). */
  apiGuard?: RequestHandler;
};

export const createApp = (): Express => {
  const app = express();
  // Issue #290: only the local nginx (loopback) may supply the client IP via X-Forwarded-For, so
  // req.ip and the rate limiters see the real visitor instead of 127.0.0.1 for everyone.
  app.set('trust proxy', 'loopback');
  app.disable('x-powered-by');
  return app;
};

export const applyBaseMiddleware = (app: Express, options: BaseMiddlewareOptions): void => {
  app.use(securityHeadersMiddleware);
  app.use(compression({
    threshold: 1024,
    filter: (req, res) => {
      const contentType = String(res.getHeader('content-type') || '');
      if (contentType.includes('text/event-stream')) {
        return false;
      }
      // Content-hashed build output under /assets/ never changes for a given filename and is
      // pre-gzip/brotli-compressed at build time (see createPrecompressedAssetsMiddleware below);
      // re-compressing it live on every cache-miss request wastes CPU/threadpool for no benefit.
      if (req.path.startsWith('/assets/')) {
        return false;
      }
      return compression.filter(req, res);
    },
  }));
  app.use(cookieParser());
  // SEC-3-1 — reject cross-site state-changing requests that carry a session cookie.
  app.use('/api', csrfOriginGuardMiddleware);
  app.use((req, res, next) => {
    const requestId = resolveRequestId(req.headers['x-request-id']);
    req.requestId = requestId;
    res.setHeader('x-request-id', requestId);
    // #31 — a request the assistant made in process carries a signed mark: record events then
    // store actor kind "agent", the run (`sourceRef agent:<runId>`) and the chat session.
    const assistant = readAssistantDispatchMark(req);
    recordEventRequestAls.run({
      req,
      ...(assistant ? { agentRunId: assistant.runId, agentChatSessionId: assistant.chatSessionId } : {}),
    }, next);
  });
  app.use((req, res, next) => {
    const requestPath = req.originalUrl.split('?')[0] || '';
    if (requestPath.startsWith('/api')) {
      // Handlers set a long cache only on a successful body. Errors stay no-store.
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
    }
    next();
  });
  app.use((req, res, next) => {
    const pending = verticalDbInstallBlockPromise();
    if (!pending) {
      next();
      return;
    }
    const requestPath = req.originalUrl.split('?')[0] || '';
    if (!requestPath.startsWith('/api') || requestPath === '/api/health' || requestPath.endsWith('/health')) {
      next();
      return;
    }
    const timeout = new Promise<'timeout'>((resolve) => {
      setTimeout(() => resolve('timeout'), 120_000);
    });
    void Promise.race([pending.then(() => 'ready' as const), timeout]).then((outcome) => {
      if (outcome === 'timeout' && verticalDbInstallBlockPromise()) {
        res.status(503).json({
          success: false,
          error: 'Database maintenance is in progress. Retry shortly.',
        });
        return;
      }
      next();
    });
  });
  app.use((req, res, next) => {
    const startedAt = process.hrtime.bigint();
    // An in-process request (EndO operations, `light-my-request`) emits `finish` twice: log it once.
    let logged = false;
    res.on('finish', () => {
      if (logged) return;
      logged = true;
      const requestPath = req.originalUrl.split('?')[0] || '';
      if (!requestPath.startsWith('/api')) {
        return;
      }
      if (
        requestPath === '/api/boot'
        || requestPath === '/api/health'
        || requestPath.endsWith('/health')
        || requestPath.includes('/member-files/')
        || requestPath.includes('/thumbnail')
      ) {
        return;
      }

      const methodLogId = options.resolveHttpMethodLogId(req);
      if (!logger.shouldLogMethod(methodLogId, LogLevel.INFO)) {
        return;
      }

      const durationMs = Number((process.hrtime.bigint() - startedAt) / BigInt(1_000_000));
      const actor = req.auth?.email
        ? req.auth.email
        : (typeof req.body?.email === 'string' ? req.body.email : 'anonymous');
      const callSuccess = res.statusCode < 400;
      const failureReason = callSuccess ? null : `HTTP ${res.statusCode}`;

      // #326: a fast, successful request keeps its row only.
      const includeRequestPayload = (!callSuccess || durationMs >= SLOW_REQUEST_MS)
        && logger.shouldLogMethod(methodLogId, LogLevel.DEBUG);
      const logMeta: Record<string, unknown> = {
        methodId: methodLogId,
        correlationId: req.requestId,
        requestId: req.requestId,
        actor,
        success: callSuccess,
        failureReason,
        statusCode: res.statusCode,
        durationMs,
        ip: req.ip,
        userId: req.auth?.userId,
        impersonatorId: req.impersonatorId,
      };
      const assistant = readAssistantDispatchMark(req);
      if (assistant) {
        logMeta.viaAssistant = { runId: assistant.runId, chatSessionId: assistant.chatSessionId ?? null, ...(assistant.grantId ? { grantId: assistant.grantId } : {}), ...(assistant.mcpClientId ? { mcpClientId: assistant.mcpClientId } : {}) };
      }

      if (includeRequestPayload) {
        const headersForLog: Record<string, unknown> = {};
        for (const [key, value] of Object.entries(req.headers)) {
          const normalizedKey = key.toLowerCase();
          if (normalizedKey === 'cookie' || normalizedKey === 'authorization') {
            headersForLog[key] = '[REDACTED]';
            continue;
          }
          headersForLog[key] = value;
        }

        const payloadForLog: Record<string, unknown> = {
          headers: headersForLog,
          params: req.params,
          query: req.query,
          body: req.body,
        };
        const { sanitized: sanitizedPayload, stats: payloadOmissions } = options.sanitizeClientPayloadForLog(payloadForLog);
        logMeta.requestPayload = sanitizedPayload;
        logMeta.requestPayloadOmissions = payloadOmissions;
      }

      logger.info('HTTP', `${req.method} ${requestLogPath(req.originalUrl)}`, logMeta);
    });
    next();
  });

  // After the log, so refused requests are in it; before the parser, so nobody can make the server read a
  // large body without a session or past a rate limit.
  if (options.apiGuard) app.use('/api', options.apiGuard);
  app.use(createJsonBodyParserMiddleware());
  app.use(jsonBodyErrorMiddleware);

  assertJwtSecretsForBoot(env.isProduction);
  if (usesDefaultJwtSecrets()) {
    logger.warn('Server', 'Using default JWT secrets. Configure platform security settings for production.');
  }
};

const IMMUTABLE_MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000;
const STATIC_ASSET_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

const PRECOMPRESSED_CONTENT_TYPES: Record<string, string> = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
};

/**
 * Serves the .br/.gz siblings generated by scripts/precompress-dist-assets.ts for /assets/
 * requests, so the immutable, content-hashed build output never has to be gzipped live (see the
 * `compression` filter above). Falls through to the plain file (via express.static) when no
 * precompressed sibling exists — e.g. a dev build that skipped the precompress step.
 */
export const createPrecompressedAssetsMiddleware = (distPath: string) => (req: Request, res: Response, next: NextFunction) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    next();
    return;
  }

  const pathname = req.path;
  if (!pathname.startsWith('/assets/')) {
    next();
    return;
  }

  const ext = path.extname(pathname);
  const contentType = PRECOMPRESSED_CONTENT_TYPES[ext];
  if (!contentType) {
    next();
    return;
  }

  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  const candidates: Array<{ encoding: 'br' | 'gzip'; suffix: string }> = [];
  if (acceptEncoding.includes('br')) {
    candidates.push({ encoding: 'br', suffix: '.br' });
  }
  if (acceptEncoding.includes('gzip')) {
    candidates.push({ encoding: 'gzip', suffix: '.gz' });
  }

  const relativePath = pathname.replace(/^\/assets\//, '');
  for (const candidate of candidates) {
    const filePath = path.join(distPath, 'assets', `${relativePath}${candidate.suffix}`);
    if (fs.existsSync(filePath)) {
      res.setHeader('Content-Encoding', candidate.encoding);
      res.setHeader('Content-Type', contentType);
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Cache-Control', `public, max-age=${Math.floor(IMMUTABLE_MAX_AGE_MS / 1000)}, immutable`);
      res.sendFile(filePath);
      return;
    }
  }

  next();
};

/** The server reads this file from disk; its version and commit are for `/api/release-info` (ADMIN, DEVELOPER). */
const PRIVATE_DIST_FILE = 'release-info.json';

/** Serve a Vite build output: content-hashed files under assets/ cached immutable, HTML never cached. */
export const createSpaDistStaticHandler = (distPath: string): RequestHandler => {
  const serveFile = createSpaDistFileHandler(distPath);
  return (req, res, next) => {
    let file = '';
    try {
      file = path.posix.basename(path.posix.normalize(decodeURIComponent(req.path).replace(/\\/g, '/'))).toLowerCase();
    } catch {
      // Not a valid address: the file handler refuses it.
    }
    if (file === PRIVATE_DIST_FILE) {
      res.status(404).type('text/plain; charset=utf-8').send('Not found');
      return;
    }
    serveFile(req, res, next);
  };
};

const createSpaDistFileHandler = (distPath: string) => express.static(distPath, {
  setHeaders: (res, filePath) => {
    const normalized = filePath.replace(/\\/g, '/');
    if (normalized.endsWith('.html')) {
      res.setHeader('Cache-Control', 'no-cache');
      return;
    }
    if (normalized.includes('/assets/')) {
      res.setHeader('Cache-Control', `public, max-age=${Math.floor(IMMUTABLE_MAX_AGE_MS / 1000)}, immutable`);
    }
  },
  maxAge: STATIC_ASSET_MAX_AGE_MS,
});

/** Pictures and fonts, the only things in the platform asset folders that a page may ask for. */
const PLATFORM_ASSET_EXTENSIONS = new Set([...WORKSPACE_ASSET_EXTENSIONS, '.otf']);
/** For an SVG opened as a page of its own: no script, no request, no origin. */
const PLATFORM_ASSET_CSP = "default-src 'none'; style-src 'unsafe-inline'; sandbox";

/**
 * Serve platform asset roots (fonts, PWA icons, package assets) with a multi-day cache. People can write
 * into these folders and the address is on the app's own origin, so any other file type is a 404 (#327 X3).
 */
export const createPlatformAssetStaticHandler = (rootPath: string): RequestHandler => {
  const serveFile = express.static(rootPath, {
    maxAge: STATIC_ASSET_MAX_AGE_MS,
    index: false,
    redirect: false,
    setHeaders: (res) => { res.setHeader('Content-Security-Policy', PLATFORM_ASSET_CSP); },
  });
  return (req, res, next) => {
    let extension = '';
    try {
      extension = path.extname(decodeURIComponent(req.path)).toLowerCase();
    } catch {
      // Not a valid address: refused below.
    }
    if (!PLATFORM_ASSET_EXTENSIONS.has(extension)) {
      res.status(404).type('text/plain; charset=utf-8').send('Not found');
      return;
    }
    serveFile(req, res, next);
  };
};

export const applyErrorMiddleware = (app: Express): void => {
  app.use(errorMiddleware);
};

/**
 * Adds routes to an app that already has its error handler (the dev server listens before the full
 * routes are ready). Express gives a thrown error only to handlers added after the route, so the
 * handler is added again; without it the client gets an HTML page instead of the JSON error.
 */
export const mountLateRoutes = async (app: Express, mount: () => Promise<void>): Promise<void> => {
  await mount();
  applyErrorMiddleware(app);
};

type GracefulShutdownOptions = {
  timeoutMs?: number;
  /** Before the server stops: ends long-lived sockets, which `server.close` would wait for. */
  onShutdownStart?: () => Promise<void>;
  onCleanup?: () => Promise<void>;
};

export const setupGracefulShutdown = (
  server: Server,
  options: GracefulShutdownOptions = {},
): void => {
  const timeoutMs = options.timeoutMs ?? 10_000;
  let shuttingDown = false;

  const shutdown = (signal: string) => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    logger.info('Server', `Received ${signal}, shutting down gracefully…`);

    const forceExitTimer = setTimeout(() => {
      logger.error('Server', 'Graceful shutdown timed out; forcing exit.');
      process.exit(1);
    }, timeoutMs);
    forceExitTimer.unref?.();

    void options.onShutdownStart?.().catch((error: unknown) => {
      logger.warn('Server', `Shutdown start error: ${error instanceof Error ? error.message : String(error)}`);
    });

    server.close(() => {
      void (async () => {
        try {
          await options.onCleanup?.();
        } catch (error: unknown) {
          const message = error instanceof Error ? error.message : String(error);
          logger.warn('Server', `Shutdown cleanup error: ${message}`);
        } finally {
          clearTimeout(forceExitTimer);
          process.exit(0);
        }
      })();
    });
  };

  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));
};

type ListenResult = {
  port: number;
  server: Server;
};

export const HTTP_KEEP_ALIVE_TIMEOUT_MS = 65_000;
export const HTTP_HEADERS_TIMEOUT_MS = 66_000;
/**
 * How long Node waits to receive the request (headers and body). This does not
 * limit SSE or other response streams. Kept at Node's 5 minute default because
 * package artifacts may be up to 512 MB; a 120s cap would abort those uploads.
 */
export const HTTP_REQUEST_TIMEOUT_MS = 300_000;

export const applyHttpServerTimeouts = (server: Server): void => {
  server.keepAliveTimeout = HTTP_KEEP_ALIVE_TIMEOUT_MS;
  server.headersTimeout = HTTP_HEADERS_TIMEOUT_MS;
  server.requestTimeout = HTTP_REQUEST_TIMEOUT_MS;
};


export const listenOnAvailablePort = async (
  app: Express,
  initialPort: number,
  maxAttempts = 25,
  /**
   * Dev should prefer `127.0.0.1`. On Windows, leftover browser tabs on `http://localhost`
   * reconnect via `::1` the instant the port opens and stampede Vite transforms until
   * `/api/boot` starves ("server up, page never loads"). Binding IPv4-loopback only
   * ignores those tabs; open `http://127.0.0.1:<port>` after Ready.
   */
  host: ListenHost = '127.0.0.1',
): Promise<ListenResult> => new Promise((resolve, reject) => {
  const tryListen = (port: number, attempt: number, bindHost: ListenHost = host) => {
    const server = app.listen({
      port,
      host: bindHost,
      ipv6Only: false,
    });
    applyHttpServerTimeouts(server);

    server.once('listening', () => {
      const elapsedMs = Math.round(process.uptime() * 1000);
      logger.info('Server', `listening on ${bindHost}:${port} after ${elapsedMs}ms`);
      resolve({ port, server });
    });

    server.once('error', (err: NodeJS.ErrnoException) => {
      server.close();
      if ((err.code === 'EAFNOSUPPORT' || err.code === 'EADDRNOTAVAIL') && bindHost === '::') {
        logger.warn('Server', 'IPv6 listen unavailable; falling back to 0.0.0.0.');
        tryListen(port, attempt, '0.0.0.0');
        return;
      }
      if (err.code === 'EADDRINUSE' && attempt < maxAttempts) {
        const nextPort = port + 1;
        logger.warn('Server', `Port ${port} is already in use. Retrying on port ${nextPort}...`);
        tryListen(nextPort, attempt + 1, bindHost);
        return;
      }
      reject(err);
    });
  };

  tryListen(initialPort, 0);
});
