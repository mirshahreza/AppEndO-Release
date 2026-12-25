import { describe, expect, it } from 'vitest';
import type { NodeCapability } from '../nodeCapabilities';
import {
  buildNodeFeatureDeniedMessage,
  nodeServesFeature,
  resolveApiRouteFeature,
} from '../nodeFeatureRoutes';

const answers = (capabilities: NodeCapability[], method: string, path: string): boolean => (
  nodeServesFeature(capabilities, resolveApiRouteFeature(path, method))
);

/** What a signed-in person needs to open a published page and work in it. */
const PUBLISHED_APP_ROUTES: Array<[string, string]> = [
  ['GET', '/api/platform/runtime-config'],
  ['GET', '/api/platform/page-bundle?path=/app/home'],
  ['GET', '/api/platform/published-designer-pages/by-path'],
  ['GET', '/api/platform/published-shell-layouts/main'],
  ['GET', '/api/platform/culture-translations/bundle/ir'],
  ['GET', '/api/platform/web-fonts'],
  ['GET', '/api/data-api/resolve-edge-model'],
  ['GET', '/api/data-api/models/orders/query-surfaces/runtime'],
  ['POST', '/api/component-designer/connectors/crm/query'],
  ['POST', '/api/component-designer/export'],
  ['POST', '/api/workflow-runtime/definitions/7/start'],
  ['GET', '/api/workflow-work-items/inbox'],
  ['GET', '/api/personal-inbox/summary'],
  ['GET', '/api/appearance/session'],
  ['POST', '/api/ai/chat/stream'],
  ['GET', '/api/packages/my-app/ui/pages/home.js'],
  ['GET', '/api/packages/my-app/assets/logo.png'],
  ['GET', '/api/packages/client-boot-modules'],
  // Server functions and package APIs have no core rule.
  ['GET', '/api/general/products'],
];

/** Building tools: a service node must not answer them. */
const BUILDER_ROUTES: Array<[string, string]> = [
  ['GET', '/api/sql-console/scripts'],
  ['POST', '/api/data-sources/query/execute'],
  ['POST', '/api/data-sources/objects/truncate'],
  ['POST', '/api/core/server-functions/execute'],
  ['POST', '/api/functions'],
  ['PUT', '/api/functions/builtin/users.list'],
  ['POST', '/api/component-designer/drafts/1/publish'],
  ['POST', '/api/workflows/definitions/1/publish'],
  ['POST', '/api/db-enrichment/runs'],
  ['POST', '/api/libraries/install'],
  ['POST', '/api/ai/agent/apply'],
  ['POST', '/api/packages/my-app/repack'],
  ['POST', '/api/packages/builder/db-capture/seed'],
];

describe('nodeFeatureRoutes', () => {
  it('answers probes, sign-in and install on every node', () => {
    for (const path of ['/api/health', '/api/ready', '/api/boot', '/api/install/status', '/api/auth/login', '/api/platform/cultures']) {
      expect(answers(['worker'], 'GET', path), path).toBe(true);
    }
    expect(answers(['worker'], 'PUT', '/api/platform/cultures')).toBe(false);
  });

  it.each(PUBLISHED_APP_ROUTES)('a service node answers %s %s', (method, path) => {
    expect(answers(['service'], method, path)).toBe(true);
  });

  it.each(BUILDER_ROUTES)('%s %s is a building tool, closed on a service node', (method, path) => {
    expect(resolveApiRouteFeature(path, method)).toBe('development');
    expect(answers(['service'], method, path)).toBe(false);
  });

  it('keeps operating an installation apart from building', () => {
    const administration: Array<[string, string]> = [
      ['GET', '/api/settings/node'],
      ['GET', '/api/users'],
      ['POST', '/api/packages/my-app/install'],
      ['GET', '/api/data-sources'],
      ['POST', '/api/data-sources/3/test'],
      ['POST', '/api/workflows/definitions/1/disable'],
      ['PUT', '/api/workflows/secret-references/4'],
      ['GET', '/api/workflow-runtime/dead-letters'],
      ['PUT', '/api/functions/entity-access/page/home'],
      ['GET', '/api/ai/settings'],
    ];
    for (const [method, path] of administration) {
      expect(resolveApiRouteFeature(path, method), `${method} ${path}`).toBe('administration');
    }
  });

  it('a production node answers everything but the building tools', () => {
    const production: NodeCapability[] = ['service', 'administration', 'worker'];
    for (const [method, path] of PUBLISHED_APP_ROUTES) expect(answers(production, method, path), path).toBe(true);
    for (const [method, path] of BUILDER_ROUTES) expect(answers(production, method, path), path).toBe(false);
    expect(answers(production, 'GET', '/api/users')).toBe(true);
    expect(answers(production, 'GET', '/api/jobs')).toBe(true);
  });

  it('sends jobs and the scheduler to worker nodes only', () => {
    expect(answers(['worker'], 'GET', '/api/jobs')).toBe(true);
    expect(answers(['worker'], 'GET', '/api/scheduler/tasks')).toBe(true);
    expect(answers(['service', 'platform'], 'GET', '/api/jobs')).toBe(false);
    expect(answers(['worker'], 'GET', '/api/general/products')).toBe(false);
  });

  it('matches whole segments, and HEAD like GET', () => {
    expect(resolveApiRouteFeature('/api/settings-of-my-app')).toBe('apps');
    expect(resolveApiRouteFeature('/api/users/')).toBe('administration');
    expect(resolveApiRouteFeature('/api/platform/page-bundle', 'HEAD')).toBe('apps');
  });

  it('names the missing feature in the refusal', () => {
    expect(buildNodeFeatureDeniedMessage('development')).toContain('development');
  });
});
