import type { Express } from 'express';
import { PROJECT_STANDARDS } from '../config/projectStandards';
import type { FullServerRuntime } from './serverBootstrapInitialize';
import { pageProfileRequestMiddleware } from './middleware/pageProfile.middleware';
import { mountAuthRoutes } from './routes/auth.routes';
import { mountBootRoutes } from './routes/boot.routes';
import { mountPlatformRoutes } from './routes/platform.routes';
import { mountReleaseInfoRoutes } from './routes/releaseInfo.routes';
import { mountRouteLoadingRoutes } from './routes/routeLoading.routes';
import { mountPwaRoutes } from './routes/pwa.routes';
import { mountInstallRoutes } from './routes/install.routes';
import { mountReadyRoute } from './routes/ready.routes';
import { pruneNodeRoutes } from './utils/pruneNodeRoutes';
import { mountDevSessionRoute } from './routes/devSession.routes';

/**
 * Minimal API surface for first SPA paint in dev — mounted before the heavy
 * `bootstrapFullRuntime` import graph finishes loading.
 */
export function mountEarlyListenRoutes(app: Express, runtime: FullServerRuntime): void {
  const { settingsPath, capabilities, nodeName } = runtime;

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      nodeName,
      capabilities,
    });
  });

  mountReadyRoute(app, {
    pool: runtime.cpPool,
    settingsPath,
    capabilities,
    nodeName,
  });
  mountDevSessionRoute(app);

  // Once, before every route it measures: a second one would count from zero again.
  app.use('/api', pageProfileRequestMiddleware);
  mountAuthRoutes(app);
  mountBootRoutes(app, { settingsPath });
  mountReleaseInfoRoutes(app);
  mountRouteLoadingRoutes(app, settingsPath);
  mountPwaRoutes(app, { settingsPath });
  mountPlatformRoutes(app);
  mountInstallRoutes(app, { settingsPath });

  app.get('/api/project-standards', (_req, res) => {
    res.json({ success: true, resource: PROJECT_STANDARDS });
  });

  pruneNodeRoutes(app, capabilities);
}