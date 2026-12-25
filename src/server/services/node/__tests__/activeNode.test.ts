import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NodeCapability } from '../../../../shared/nodeCapabilities';
import { resolveFileManagerPath } from '../../../domain/file-manager/pathScope';
import { createRouteAccessChecker } from '../../api-catalog/routeAccess';
import { assertPackageSourceAllowed } from '../../package/packageSourcePolicy';
import { builderAreaRefusal } from '../../settings/builderAreaGate';
import { mergeNodeSettings } from '../../settings/settingsScope.service';
import { ToolRegistry } from '../../../../core/ai/tools/ToolRegistry';
import type { NativeToolDefinition } from '../../../../core/ai/tools/types';
import {
  activeNodeOffersTool,
  activeNodeServesRoute,
  assertNodeOffersDevelopment,
  getActiveNodeFeatures,
  setActiveNodeCapabilities,
} from '../activeNode';

const PRODUCTION: NodeCapability[] = ['service', 'administration', 'worker'];
const FULL: NodeCapability[] = ['service', 'platform', 'worker'];

afterEach(() => {
  setActiveNodeCapabilities(null);
  vi.unstubAllEnvs();
});

describe('active node', () => {
  it('leaves nothing out in scripts and on a full node', () => {
    for (const capabilities of [null, FULL]) {
      setActiveNodeCapabilities(capabilities);
      expect(getActiveNodeFeatures()).toEqual(['development', 'administration', 'apps', 'worker']);
      expect(activeNodeServesRoute('/api/sql-console/scripts', 'GET')).toBe(true);
      expect(activeNodeOffersTool('draft_server_function')).toBe(true);
      expect(() => assertPackageSourceAllowed(null)).not.toThrow();
    }
  });

  it('a production node has everything but building', () => {
    setActiveNodeCapabilities(PRODUCTION);
    expect(getActiveNodeFeatures()).toEqual(['administration', 'apps', 'worker']);
    expect(activeNodeServesRoute('/api/users', 'GET')).toBe(true);
    expect(activeNodeServesRoute('/api/sql-console/scripts', 'GET')).toBe(false);
    expect(activeNodeOffersTool('draft_server_function')).toBe(false);
    expect(builderAreaRefusal('serverFunctions')).toContain('not part of this node');
    expect(() => assertNodeOffersDevelopment('closed')).toThrow('closed');
  });

  it('building tools are not registered on a production node', () => {
    const tool = (name: string) => ({ name, description: name, parameters: {}, group: 'draft' }) as unknown as NativeToolDefinition;
    const names = (): string[] => {
      const registry = new ToolRegistry({ mode: 'agent', allowedGroups: ['draft'] });
      registry.register(tool('draft_server_function'));
      return registry.listDefinitions().map((item) => item.name);
    };
    expect(names()).toEqual(['draft_server_function']);
    setActiveNodeCapabilities(PRODUCTION);
    expect(names()).toEqual([]);
  });

  it('a worker keeps the tools of background tasks, without building', () => {
    setActiveNodeCapabilities(['worker']);
    expect(activeNodeOffersTool('run_operation')).toBe(true);
    expect(activeNodeOffersTool('draft_server_function')).toBe(false);
  });

  it('chat operations on a route this node leaves out are refused, for an admin too', async () => {
    setActiveNodeCapabilities(PRODUCTION);
    const canAccess = await createRouteAccessChecker();
    const admin = { userId: 1, roles: ['ADMIN'], isAdmin: true } as unknown as Parameters<typeof canAccess>[1];
    expect(await canAccess({ method: 'GET', path: '/api/sql-console/scripts' }, admin)).toBe(false);
  });

  describe('files', () => {
    it('closes the project folder and the folders that hold code', () => {
      setActiveNodeCapabilities(PRODUCTION);
      expect(resolveFileManagerPath('src', 'project').ok).toBe(false);
      for (const folder of ['server-functions/x.ts', 'designer/a.json', 'platform-registry/pages.json', 'Server-Functions/x.ts', 'local/edge-models/x.json', 'designer./a.json', 'DESIGN~1/a.json', 'designer::$DATA']) {
        expect(resolveFileManagerPath(`workspace/${folder}`, 'workspace').ok, folder).toBe(false);
      }
      expect(resolveFileManagerPath('workspace/assets/logo.png', 'workspace').ok).toBe(true);
      expect(resolveFileManagerPath('workspace', 'workspace').ok).toBe(true);
    });

    it('leaves them open on a full node', () => {
      setActiveNodeCapabilities(FULL);
      expect(resolveFileManagerPath('src', 'project').ok).toBe(true);
      expect(resolveFileManagerPath('workspace/server-functions/x.ts', 'workspace').ok).toBe(true);
    });
  });

  describe('packages', () => {
    it('takes only signed files, unless the server allows the others', () => {
      setActiveNodeCapabilities(PRODUCTION);
      expect(() => assertPackageSourceAllowed('a'.repeat(64))).not.toThrow();
      expect(() => assertPackageSourceAllowed(null)).toThrow('signed package catalog');
      vi.stubEnv('APPENDO_ALLOW_UNSIGNED_PACKAGES', '1');
      expect(() => assertPackageSourceAllowed(null)).not.toThrow();
    });
  });

  describe('settings', () => {
    let file = '';
    beforeEach(() => {
      file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'node-settings-')), 'settings.json');
      fs.writeFileSync(file, JSON.stringify({ runtime: { nodeName: 'a', capabilities: ['service'] } }));
    });
    afterEach(() => fs.rmSync(path.dirname(file), { recursive: true, force: true }));

    it('never change what a node offers', () => {
      const before = fs.readFileSync(file, 'utf8');
      expect(() => mergeNodeSettings(file, { capabilities: ['service', 'platform', 'worker'] })).toThrow('change on the server');
      expect(fs.readFileSync(file, 'utf8')).toBe(before);
    });
  });
});
