import fs from 'fs';
import path from 'path';
import express from 'express';
import { types } from 'pg';

// PostgreSQL BIGINT columns are returned as strings by default in node-pg.
types.setTypeParser(20, (value) => parseInt(value, 10));
import { shutdownIsolatePool } from '../core/api/isolate/isolatePool';
import { resetEdgeDbRouterCaches } from '../core/database/EdgeDbRouter';
import { shutdownLogPersistence } from '../core/logging/PinoRuntime';
import { shutdownComponentUsagePersistence } from './services/component-usage/componentUsagePersistence.service';
import { logger } from '../core/logging/Logger';
import { env } from './config/env';
import { defaultRuntimeListenHost, resolveListenHost } from './config/listenHost';
import { closeControlPlanePool } from './db/controlPlane';
import { closeControlPlaneSequelize } from './db/controlPlaneSequelize';
import {
  applyBaseMiddleware,
  applyErrorMiddleware,
  mountLateRoutes,
  createApp,
  createPrecompressedAssetsMiddleware,
  createSpaDistStaticHandler,
  listenOnAvailablePort,
  setupGracefulShutdown,
} from './app';
import { stopClusterBackgroundWorkers } from './services/background-workers/clusterBackgroundWorkers';
import { attachPackageWebSockets } from './services/package-runtime/packageWebSocketUpgrade';
import { disposePackageServerModules } from './services/package-runtime/packageServerModuleRuntime.service';
import {
  resolveHttpMethodLogId,
  sanitizeRequestPayloadForLog,
} from './utils/httpLogging';
import { resolveClientDistPath } from './utils/clientDistPath';
import { startDevViteChild, type DevViteChild } from './utils/devViteChild';
import { reclaimOperatorDevLineIfOccupied } from './utils/reclaimOperatorDevLine';
import { createRootRedirectMiddleware } from './http/rootRedirect';
import {
  getRequestPathname,
  isApiRequestPath,
  shouldBypassSpaDevMiddleware,
  shouldServeSpaIndexHtmlForPath,
} from './utils/requestPaths';
import { parseDashboardEmbedRequest } from '../shared/lib/dashboardCanvas';
import { isOperatorDevPortStrict } from '../shared/lib/operatorDevPortPolicy';
import { sendSpaIndexHtml } from './middleware/dashboardEmbedHeaders';
import { stripSpaBookmarkQueryParamsMiddleware } from './middleware/stripSpaBookmarkQueryParams';
import { readRuntimeSettings, resolveActiveSettingsPath, resolveListenPort } from './config/settingsFile';
export async function startServer() {
  const bootStartedAt = Date.now();
  const bootMark = (label: string) => {
    console.log(`[AppEndO] +${Date.now() - bootStartedAt}ms ${label}`);
  };
  console.log('[AppEndO] Starting server…');

  const settingsPath = resolveActiveSettingsPath();
  const { isInstallComplete } = await import('./db/installSettingsStore');
  if (!isInstallComplete(settingsPath)) {
    const { adoptSettingsFileJwtSecrets, runServerFirstBootBootstrap } = await import('./setup/deployServerBoot');
    const firstBoot = await runServerFirstBootBootstrap(settingsPath);
    if (firstBoot !== 'ready' || !isInstallComplete(settingsPath)) {
      adoptSettingsFileJwtSecrets(settingsPath);
      const { startInstallPendingServer } = await import('./bootstrapInstallPending');
      const { installedApiExposureRules } = await import('./verticals/installedApiExposureRules');
      await startInstallPendingServer(settingsPath, installedApiExposureRules());
      return;
    }
  } else {
    const { findDeploySnapshotRoot } = await import('../../scripts/deploy/resolveDeployRoot');
    const deployRoot = findDeploySnapshotRoot(process.cwd());
    if (deployRoot) {
      const {
        seedDeployRuntimeWorkspaceFromReleaseArtifact,
        seedSnapshotDesigner,
        seedSnapshotPlatformRegistry,
      } = await import('./setup/deployServerBoot');
      const { isDeployCopyOnlyMode } = await import('../../scripts/deploy/bootstrapPlan');
      if (isDeployCopyOnlyMode()) {
        seedDeployRuntimeWorkspaceFromReleaseArtifact(deployRoot);
      } else {
        seedSnapshotPlatformRegistry(deployRoot);
        seedSnapshotDesigner(deployRoot);
      }
    }

    const { isDeployCopyOnlyMode } = await import('../../scripts/deploy/bootstrapPlan');
    if (!isDeployCopyOnlyMode()) {
      const { runDeployUpgradePackageSync } = await import('./setup/deployServerBoot');
      await runDeployUpgradePackageSync(settingsPath);
    } else {
      console.log('[boot] APPENDO_DEPLOY_COPY_ONLY=1 — skipping release upgrade package sync.');
    }
  }

  // Vite is a separate process — start it in parallel with DB/settings/route init so
  // READY is not "API time + Vite time". Prefer the configured port; if listen has to
  // bump the port we restart the child once (rare after restart-dev frees 3000+).
  const runtimeSettings = readRuntimeSettings(settingsPath);
  const preferredPort = resolveListenPort(runtimeSettings);
  const configuredHmrPort = Number(runtimeSettings.runtime?.hmrPort);
  const hmrPort = Number.isFinite(configuredHmrPort) && configuredHmrPort > 0
    ? configuredHmrPort
    : preferredPort + 100;
  const initializeModulePromise = import('./serverBootstrapInitialize');
  // Defer the heavy route graph (12s+ tsx import) until after dev listen when possible.
  const fullRuntimeModulePromise = import('./bootstrapFullRuntime');
  const devEarlyListen = !env.isProduction;
  let viteChildPromise: Promise<DevViteChild> | null = null;
  if (!env.isProduction) {
    await reclaimOperatorDevLineIfOccupied({ apiPort: preferredPort, hmrPort });
    bootMark('Starting Vite child (overlapping API init)…');
    viteChildPromise = startDevViteChild({
      publicPort: preferredPort,
      preferredServerPort: preferredPort,
    });
  }

  const { initializeFullServerRuntime } = await initializeModulePromise;
  const runtime = await initializeFullServerRuntime(settingsPath);
  bootMark('API runtime ready');
  const app = createApp();
  const PORT = resolveListenPort(runtime);
  {
    // #321 — EndO operations run as requests through this same app.
    const { setInProcessDispatchApp } = await import('./services/api-catalog/inProcessDispatch');
    setInProcessDispatchApp(app);
  }

  {
    const { createApiExposureGuard } = await import('./middleware/apiExposureGuard');
    const { installedApiExposureRules } = await import('./verticals/installedApiExposureRules');
    const { readSettingsObject } = await import('./config/settingsFile');
    applyBaseMiddleware(app, {
      resolveHttpMethodLogId,
      sanitizeClientPayloadForLog: sanitizeRequestPayloadForLog,
      // Issue #290: classify every /api request, block internal ones without a session, rate-limit public ones.
      apiGuard: createApiExposureGuard({
        rules: installedApiExposureRules(),
        readSettings: () => readSettingsObject(settingsPath).apiExposure,
      }),
    });
  }
  app.use(createRootRedirectMiddleware());
  app.use(stripSpaBookmarkQueryParamsMiddleware);

  // MUST run before API routes: /api/boot is handled earlier in the stack, so a
  // listener registered on the Vite middleware never sees it. Without this, the SPA
  // gate could only "open" via a timer — leftover tabs then stampede Vite and starve
  // boot (multi‑GB RAM, blank page).
  let spaModulesOpen = env.isProduction;
  let devServerListening = false;
  let devViteWarmUpDone = false;
  let devViteWarmUpTracked = false;
  let spaGateFallbackTimer: ReturnType<typeof setTimeout> | undefined;
  const openSpaModulesGate = (reason: string) => {
    if (spaModulesOpen) {
      return;
    }
    spaModulesOpen = true;
    if (spaGateFallbackTimer) {
      clearTimeout(spaGateFallbackTimer);
      spaGateFallbackTimer = undefined;
    }
    console.log(`[AppEndO] SPA module gate open (${reason}).`);
  };
  const tryOpenSpaGateAfterDevWarmUp = () => {
    if (!devServerListening || !devViteWarmUpDone) {
      return;
    }
    openSpaModulesGate('Vite warm-up complete');
  };
  const scheduleSpaGateFallbackAfterListen = () => {
    if (env.isProduction || spaModulesOpen) {
      return;
    }
    spaGateFallbackTimer = setTimeout(() => {
      openSpaModulesGate('startup timeout');
    }, 4_000);
  };
  const trackDevViteWarmUpCompletion = (child: DevViteChild, reset = false) => {
    if (reset) {
      devViteWarmUpTracked = false;
      devViteWarmUpDone = false;
    }
    if (devViteWarmUpTracked) {
      return;
    }
    devViteWarmUpTracked = true;
    void child.warmUpReady.then(() => {
      devViteWarmUpDone = true;
      tryOpenSpaGateAfterDevWarmUp();
    }).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      console.warn(`[AppEndO] Vite warm-up failed (SPA gate stays on /api/boot): ${message}`);
    });
  };
  app.use((req, res, next) => {
    if (getRequestPathname(req) !== '/api/boot') {
      next();
      return;
    }
    res.on('finish', () => {
      if (res.statusCode < 500) {
        openSpaModulesGate('first successful /api/boot');
      }
    });
    next();
  });

  if (devEarlyListen) {
    const { mountEarlyListenRoutes } = await import('./mountEarlyListenRoutes');
    mountEarlyListenRoutes(app, runtime);
    bootMark('Early listen routes mounted');
  } else {
    const { mountFullServerRoutes } = await fullRuntimeModulePromise;
    await mountFullServerRoutes(app, runtime, {
      parentApp: app,
      includeInstallRoutes: true,
      includeCoreApiEndpoints: true,
    });
    bootMark('Routes mounted');
  }

  applyErrorMiddleware(app);

  let viteChild: DevViteChild | null = null;
  if (!env.isProduction && viteChildPromise) {
    // Overlap Vite boot with Express listen — API (/api/boot, /api/health) must not wait
    // for the child transform server. Module proxy 503s until viteChild is assigned.
    void viteChildPromise.then((child) => {
      viteChild = child;
      bootMark(`Vite child ready on 127.0.0.1:${child.port}`);
      trackDevViteWarmUpCompletion(child);
    });
  }

  if (!env.isProduction) {
    // Vite runs in a child process (see startDevViteChild). Until /api/boot succeeds we
    // serve index.html from disk so Cursor Simple Browser / leftover tabs cannot stampede
    // transforms inside the API process.
    const indexHtmlPath = path.join(process.cwd(), 'index.html');
    const publicDir = path.join(process.cwd(), 'public');
    // Queue (don't 503) when the Vite child is busy. Hard 503 broke dynamic import()
    // retries while Cursor Simple Browser held every slot open.
    // The 12-slot queue starved HTTP/1.1 (6 connections) and cached failed
    // dynamic imports. Dev no longer caps in-flight Vite proxies.
    const MAX_VITE_PROXY_IN_FLIGHT = Number.POSITIVE_INFINITY;
    let viteProxyInFlight = 0;
    const viteProxyWaiters: Array<() => void> = [];
    const acquireViteProxySlot = (): Promise<boolean> => new Promise((resolve) => {
      const deadlineMs = 60_000;
      let settled = false;
      const settle = (value: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(deadlineTimer);
        resolve(value);
      };
      // A waiter only got re-checked when some other request released a slot. If
      // releases stopped arriving (the exact wedge this queue exists to survive),
      // the deadline was never re-evaluated and the request hung forever instead
      // of falling back to a retryable 503. This timer enforces the deadline
      // independently of any release event.
      const deadlineTimer = setTimeout(() => settle(false), deadlineMs);
      const tryAcquire = () => {
        if (settled) {
          // Already timed out while queued — don't consume a real waiter's turn;
          // let this release cascade straight to the next live waiter.
          const next = viteProxyWaiters.shift();
          if (next) next();
          return;
        }
        if (viteProxyInFlight < MAX_VITE_PROXY_IN_FLIGHT) {
          viteProxyInFlight += 1;
          settle(true);
          return;
        }
        viteProxyWaiters.push(tryAcquire);
      };
      tryAcquire();
    });
    const releaseViteProxySlot = () => {
      viteProxyInFlight = Math.max(0, viteProxyInFlight - 1);
      const next = viteProxyWaiters.shift();
      if (next) next();
    };
    app.use(express.static(publicDir, { index: false, fallthrough: true }));
    app.use((req, res, next) => {
      if (shouldBypassSpaDevMiddleware(req)) {
        next();
        return;
      }
      const pathname = getRequestPathname(req);
      // Always serve the splash shell from disk — never through Vite. Proxying `/`
      // into a busy Vite child made the first paint hang for tens of seconds even
      // though /api/boot was already healthy. Module graph still loads via import().
      // Embed/snapshot HTML also stays on disk so frame-ancestors is not overwritten by the Vite proxy.
      const wantsHtmlShell = pathname === '/'
        || pathname === '/index.html'
        || parseDashboardEmbedRequest(req.originalUrl || req.url || '').needsFramePolicy
        || (
          req.method === 'GET'
          && !spaModulesOpen
          && !pathname.startsWith('/src/')
          && !pathname.startsWith('/@')
          && !pathname.startsWith('/node_modules/')
          && !/\.(?:t|j)sx?$|\.mjs$|\.css$|\.map$/i.test(pathname)
        );
      if (wantsHtmlShell && fs.existsSync(indexHtmlPath)) {
        void sendSpaIndexHtml(req, res, indexHtmlPath);
        return;
      }
      if (!spaModulesOpen) {
        res.statusCode = 503;
        res.setHeader('Retry-After', '1');
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.end('AppEndO is starting — waiting for /api/boot');
        return;
      }
      if (!viteChild) {
        res.statusCode = 503;
        res.setHeader('Retry-After', '1');
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.end('AppEndO is starting Vite…');
        return;
      }
      const child = viteChild;
      void acquireViteProxySlot().then((acquired) => {
        if (!acquired) {
          res.statusCode = 503;
          res.setHeader('Retry-After', '2');
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
          res.end('AppEndO is loading modules — retry');
          return;
        }
        let released = false;
        const release = () => {
          if (released) return;
          released = true;
          releaseViteProxySlot();
        };
        res.on('finish', release);
        res.on('close', release);
        child.proxyHttp(req, res);
      });
    });
  } else {
    const distPath = resolveClientDistPath();
    app.use((req, res, next) => {
      const pathname = getRequestPathname(req);
      if (pathname === '/sw.js' || /^\/workbox-[a-z0-9]+\.js$/i.test(pathname)) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      }
      next();
    });
    app.use(createPrecompressedAssetsMiddleware(distPath));
    app.use(createSpaDistStaticHandler(distPath));
    app.get('*', (req, res, next) => {
      const pathname = getRequestPathname(req);
      if (!shouldServeSpaIndexHtmlForPath(pathname)) {
        if (isApiRequestPath(pathname)) {
          next();
          return;
        }
        res.status(404).type('text/plain; charset=utf-8').send('Not found');
        return;
      }
      void sendSpaIndexHtml(req, res, path.join(distPath, 'index.html'));
    });
  }

  try {
    // Production: dual-stack. Development: IPv4 loopback only (see listenOnAvailablePort).
    // APPENDO_LISTEN_HOST overrides either default (SEC-3-2).
    const listenHost = resolveListenHost(defaultRuntimeListenHost(env.isProduction));
    const portAttempts = !env.isProduction && isOperatorDevPortStrict() ? 1 : 25;
    const { port: activePort, server } = await listenOnAvailablePort(app, PORT, portAttempts, listenHost);
    attachPackageWebSockets(server);
    bootMark(`Listening on 127.0.0.1:${activePort}`);
    if (!env.isProduction) {
      devServerListening = true;
      if (viteChild) {
        trackDevViteWarmUpCompletion(viteChild);
      }
      tryOpenSpaGateAfterDevWarmUp();
      scheduleSpaGateFallbackAfterListen();
    }

    if (!env.isProduction && viteChildPromise && !viteChild) {
      viteChild = await viteChildPromise;
      bootMark(`Vite child ready on 127.0.0.1:${viteChild.port}`);
      trackDevViteWarmUpCompletion(viteChild);
      tryOpenSpaGateAfterDevWarmUp();
    }

    setupGracefulShutdown(server, {
      onShutdownStart: disposePackageServerModules,
      onCleanup: async () => {
        viteChild?.stop();
        await stopClusterBackgroundWorkers();
        await shutdownComponentUsagePersistence();
        await shutdownLogPersistence();
        await shutdownIsolatePool();
        await resetEdgeDbRouterCaches();
        await closeControlPlaneSequelize();
        await closeControlPlanePool();
      },
    });

    if (!env.isProduction && viteChild) {
      // Prefer configured port for APPEND_O_DEV_CLIENT_PORT. If listen bumped the public
      // port, restart the child once so the browser proxy/HMR ports stay aligned.
      if (activePort !== preferredPort) {
        console.warn(
          `[AppEndO] Public port is ${activePort} (preferred ${preferredPort}); restarting Vite child with matching client port…`,
        );
        viteChild.stop();
        viteChild = await startDevViteChild({
          publicPort: activePort,
          preferredServerPort: PORT,
        });
        bootMark(`Vite child restarted on 127.0.0.1:${viteChild.port}`);
        trackDevViteWarmUpCompletion(viteChild, true);
      }
      console.log(
        `[AppEndO] Vite child ready on 127.0.0.1:${viteChild.port} `
        + `(modules proxied via :${activePort}; HMR ws://127.0.0.1:${viteChild.port})`,
      );
    }

    const url = `http://127.0.0.1:${activePort}`;
    logger.info('Server', `Server running on ${url}`);
    console.log(`[AppEndO] Server running on ${url}`);
    bootMark('READY');
    console.log(`[AppEndO] READY — open ${url} (use 127.0.0.1, not localhost)`);
    const { mountFullServerRoutes, startPostListenBackgroundTasks } = await fullRuntimeModulePromise;
    if (devEarlyListen) {
      await mountLateRoutes(app, () => mountFullServerRoutes(app, runtime, {
        parentApp: app,
        includeInstallRoutes: true,
        includeCoreApiEndpoints: true,
        listenCriticalRoutesMounted: true,
      }));
      bootMark('Full routes mounted');
    }
    startPostListenBackgroundTasks(runtime);
  } catch (err: unknown) {
    viteChild?.stop();
    const message = err instanceof Error ? err.stack || err.message : String(err);
    console.error(`[AppEndO] Server error: ${message}`);
    try {
      logger.error('Server', `Server error: ${message}`);
    } catch {
      // Pino file transport may not be ready during early exit.
    }
    process.exit(1);
  }
}
