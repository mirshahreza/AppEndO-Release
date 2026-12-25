/**
 * Every core route, page and assistant tool belongs to a node feature (issue #316), so a node type
 * can leave it out. A new one without a feature fails here.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { collectApiRoutes } from '../apiInventory';
import { registerNativeTools } from '../../../src/core/ai/tools/native/registerNativeTools';
import { BUILTIN_CAPABILITY_PACK_REGISTRARS } from '../../../src/server/services/ai/mcp/builtin';
import { NODE_CAPABILITY_ORDER } from '../../../src/shared/nodeCapabilities';
import { ASSISTANT_TOOL_FEATURES, CORE_PAGE_FEATURES } from '../../../src/shared/nodeFeatures';
import {
  findNodeFeatureRouteRule,
  NODE_FEATURE_ROUTE_RULES,
  nodeServesFeature,
} from '../../../src/shared/nodeFeatureRoutes';

const PAGE_MODULES_DIR = path.resolve(__dirname, '../../../src/config/platform-registry/page-modules');

/** Mounted in the bootstrap files, which the route scan does not read. */
const BOOTSTRAP_RULES = ['/health', '/project-standards'];

const VERBS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

/** One call per route, with a sample value for each path parameter. */
const calls = collectApiRoutes().flatMap((route) => (
  (route.method === 'ALL' ? VERBS : [route.method]).map((method) => ({
    method,
    path: route.path.replace(/:\w+(?:\([^)]*\))?/g, 'x').replace(/\*/g, 'x'),
    label: `${method} ${route.path}`,
  }))
));

describe('node features (#316)', () => {
  it('every core route has a feature (add it to ROUTE_FEATURE_RULES in nodeFeatureRoutes.ts)', () => {
    expect(calls.length).toBeGreaterThan(500);
    const missing = calls.filter((call) => !findNodeFeatureRouteRule(call.path, call.method));
    expect(missing.map((call) => call.label)).toEqual([]);
  });

  it('every rule decides at least one route', () => {
    const used = new Set(calls.map((call) => findNodeFeatureRouteRule(call.path, call.method)?.rule));
    const stale = NODE_FEATURE_ROUTE_RULES.filter((rule) => !used.has(rule) && !BOOTSTRAP_RULES.includes(rule));
    expect(stale).toEqual([]);
  });

  it('a full node answers every core route', () => {
    const refused = calls.filter((call) => (
      !nodeServesFeature(NODE_CAPABILITY_ORDER, findNodeFeatureRouteRule(call.path, call.method)?.feature ?? 'apps')
    ));
    expect(refused.map((call) => call.label)).toEqual([]);
  });

  it('every core page has a feature', () => {
    const pageKeys = fs.readdirSync(PAGE_MODULES_DIR).map((file) => path.basename(file, '.json'));
    expect(Object.keys(CORE_PAGE_FEATURES).sort()).toEqual(pageKeys.sort());
  });

  it('every built-in assistant tool has a feature', () => {
    const names = new Set<string>();
    const collect = { register: (tool: { name: string }) => { names.add(tool.name); } };
    registerNativeTools(collect);
    Object.values(BUILTIN_CAPABILITY_PACK_REGISTRARS).forEach((register) => register?.(collect));
    expect(Object.keys(ASSISTANT_TOOL_FEATURES).sort()).toEqual([...names].sort());
  });
});
