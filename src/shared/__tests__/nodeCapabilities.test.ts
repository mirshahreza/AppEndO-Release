import { afterEach, describe, expect, it, vi } from 'vitest';
import { normalizeNodeCapabilities, resolveActiveNodeCapabilities } from '../nodeCapabilities';
import { isPageLeftOut, resolveNodeFeatures } from '../nodeFeatures';
import { DEFAULT_PLATFORM_STUDIO_TOOLS_CONFIG, limitStudioToolsToNode } from '../api/contracts/studioTools/config';

describe('node capabilities', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('reads a production node from the environment', () => {
    vi.stubEnv('APPENDO_NODE_CAPABILITIES', 'service, administration, worker');
    const capabilities = resolveActiveNodeCapabilities({ capabilities: ['service', 'platform', 'worker'] });
    expect(capabilities).toEqual(['service', 'administration', 'worker']);
    expect([...resolveNodeFeatures(capabilities)].sort()).toEqual(['administration', 'apps', 'worker']);
  });

  it('a typo stops the node instead of opening everything', () => {
    vi.stubEnv('APPENDO_NODE_CAPABILITIES', 'service,administraton');
    expect(() => resolveActiveNodeCapabilities({})).toThrow('Unknown node capabilities');
    expect(() => normalizeNodeCapabilities({ capabilities: ['servce'] })).toThrow('Unknown node capabilities');
  });

  it('settings without capabilities stay a full node', () => {
    expect(normalizeNodeCapabilities({})).toEqual(['service', 'platform', 'worker']);
  });
});

describe('what the panel shows of a node', () => {
  it('leaves out core pages only', () => {
    expect(isPageLeftOut('sql-console', ['administration', 'apps'])).toBe(true);
    expect(isPageLeftOut('users', ['administration', 'apps'])).toBe(false);
    expect(isPageLeftOut('users', ['apps'])).toBe(true);
    expect(isPageLeftOut('a-package-page', ['apps'])).toBe(false);
  });

  it('a service node opens the home page a portal lands on', () => {
    expect(isPageLeftOut('dashboard', ['apps'])).toBe(false);
  });

  it('switches cannot open what the node leaves out', () => {
    const config = DEFAULT_PLATFORM_STUDIO_TOOLS_CONFIG;
    expect(limitStudioToolsToNode(config, ['development', 'administration', 'apps'])).toEqual(config);
    const production = limitStudioToolsToNode(config, ['administration', 'apps']);
    expect(production.enabled).toBe(true);
    expect(production.builders).toEqual({ clientComponents: false, serverFunctions: false });
    expect(limitStudioToolsToNode(config, ['apps']).enabled).toBe(false);
  });
});
