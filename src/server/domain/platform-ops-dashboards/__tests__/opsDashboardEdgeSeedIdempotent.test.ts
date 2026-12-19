import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StoredDataSource } from '../../../db/dataSourcesStore';

// Boot runs seedOpsDashboardEdgeLayer on every machine. The em_ops_* models, their pivot APIs and
// published functions are committed, so on the committed tree the seed must write nothing,
// whatever this machine's data source id is.

const repoRoot = process.cwd();
const COPIED = ['workspace/edge-models', 'workspace/edge-apis', 'workspace/server-functions', 'workspace/edge-model-studio-meta'];

const snapshot = (root: string): Map<string, string> => {
  const files = new Map<string, string>();
  const walk = (current: string) => {
    if (!fs.existsSync(current)) return;
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (entry.name === 'locks' || entry.name === 'temp') continue;
        walk(full);
      } else {
        files.set(path.relative(root, full), fs.readFileSync(full, 'utf8'));
      }
    }
  };
  walk(path.join(root, 'workspace'));
  return files;
};

const changedFiles = (before: Map<string, string>, after: Map<string, string>): string[] => {
  const names = new Set([...before.keys(), ...after.keys()]);
  return [...names].filter((name) => before.get(name) !== after.get(name)).sort();
};

const machineDataSource = { id: 'ds_this_machine_only', isDefault: true, type: 'SQL Server' } as unknown as StoredDataSource;

describe('seedOpsDashboardEdgeLayer', () => {
  let originalCwd = '';
  let tempRoot = '';

  beforeEach(() => {
    originalCwd = process.cwd();
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'appendo-ops-seed-'));
    for (const dir of COPIED) {
      const source = path.join(repoRoot, dir);
      if (fs.existsSync(source)) fs.cpSync(source, path.join(tempRoot, dir), { recursive: true });
    }
    fs.mkdirSync(path.join(tempRoot, 'workspace/temp'), { recursive: true });
    process.chdir(tempRoot);
    vi.resetModules();
  });

  afterEach(() => {
    process.chdir(originalCwd);
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });

  it('writes nothing on the committed tree, on a machine with another data source id', async () => {
    const committed = snapshot(tempRoot);
    const { seedOpsDashboardEdgeLayer, OPS_DASHBOARD_DATA_SOURCE_ID } = await import('../opsDashboardEdgeSeed');
    const models = seedOpsDashboardEdgeLayer(machineDataSource);
    expect([...models.values()].every((model) => model.dataSourceId === OPS_DASHBOARD_DATA_SOURCE_ID)).toBe(true);
    const afterFirst = snapshot(tempRoot);
    expect(changedFiles(committed, afterFirst)).toEqual([]);

    seedOpsDashboardEdgeLayer(machineDataSource);
    expect(changedFiles(afterFirst, snapshot(tempRoot))).toEqual([]);
  });

  it('never makes an ops model a duplicate of a product model, so the duplicate collapse deletes nothing', async () => {
    const committed = snapshot(tempRoot);
    const { seedOpsDashboardEdgeLayer } = await import('../opsDashboardEdgeSeed');
    seedOpsDashboardEdgeLayer(machineDataSource);
    const { collapseDuplicateEdgeModels } = await import('../../../services/data-api/edgeCapabilityDeleteCleanup');
    expect(collapseDuplicateEdgeModels()).toBe(0);
    expect(changedFiles(committed, snapshot(tempRoot))).toEqual([]);
  });
});