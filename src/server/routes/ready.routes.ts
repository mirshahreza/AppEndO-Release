import type { Express } from 'express';
import type { Pool } from 'pg';
import type { NodeCapability } from '../../shared/nodeCapabilities';
import { recordFreeze, recordPageSpeed, readClientDiagnostics } from '../diagnostics/clientDiagnosticsStore';
import { evaluateNodeReadiness } from '../services/nodeReadiness.service';
import { mountAboutRoute } from './about.routes';
import { requireAdminOrDeveloper, requireAuth } from '../middleware/auth.middleware';
import { mayReadBuildIdentity } from '../middleware/buildIdentityAccess';
import { mountCspReportRoute } from './cspReport.routes';

function mountClientDiagnosticsRoute(app: Express): void {
  app.post('/api/client-diagnostics', (req, res) => {
    const body = req.body as { route?: unknown; durationMs?: unknown; name?: unknown; visits?: unknown } | undefined;
    const durationMs = Number(body?.durationMs);
    if (Number.isFinite(durationMs) && durationMs >= 2_000) {
      recordFreeze({
        route: typeof body?.route === 'string' ? body.route.slice(0, 200) : '',
        durationMs,
        name: typeof body?.name === 'string' ? body.name.slice(0, 80) : 'longtask',
        at: new Date().toISOString(),
      });
    }
    recordPageSpeed(body?.visits);
    res.json({ success: true });
  });
  app.get('/api/client-diagnostics', requireAuth, requireAdminOrDeveloper, (_req, res) => {
    res.json({ success: true, ...readClientDiagnostics() });
  });
}

export function mountReadyRoute(
  app: Express,
  input: {
    pool?: Pool;
    settingsPath: string;
    capabilities: readonly NodeCapability[];
    nodeName: string;
  },
): void {
  app.get('/api/ready', async (req, res) => {
    const { identity, ...status } = await evaluateNodeReadiness({
      pool: input.pool,
      settingsPath: input.settingsPath,
      capabilities: input.capabilities,
      nodeName: input.nodeName,
    });
    const report = identity && mayReadBuildIdentity(req) ? { ...status, identity } : status;
    if (report.status === 'ready') {
      res.json(report);
      return;
    }
    res.status(503).json(report);
  });
  mountAboutRoute(app);
  mountClientDiagnosticsRoute(app);
  mountCspReportRoute(app);
}
