import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EdgeModelDefinition } from '../../../../shared/api/contracts/data-api';

const dirs = vi.hoisted(() => {
  const nodePath = require('node:path') as typeof import('node:path');
  const nodeOs = require('node:os') as typeof import('node:os');
  const root = nodePath.join(nodeOs.tmpdir(), `appendo-edge-model-overlay-${process.pid}`);
  return {
    root,
    tracked: nodePath.join(root, 'edge-models'),
    overlay: nodePath.join(root, 'local', 'edge-models'),
    temp: nodePath.join(root, 'temp'),
    locks: nodePath.join(root, 'edge-models', 'locks'),
  };
});

vi.mock('../../../../core/runtime/runtimePaths', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/runtime/runtimePaths')>();
  return {
    ...actual,
    runtimeDirs: {
      ...actual.runtimeDirs,
      edgeModels: dirs.tracked,
      edgeModelsLocal: dirs.overlay,
      edgeModelsLocks: dirs.locks,
      edgeModelsLocalLocks: path.join(dirs.overlay, 'locks'),
      workspaceTemp: dirs.temp,
    },
    EDGE_MODELS_INDEX_PATH: path.join(dirs.tracked, 'index.json'),
    EDGE_MODELS_LOCAL_INDEX_PATH: path.join(dirs.overlay, 'index.json'),
  };
});

import {
  deleteEdgeModel,
  getEdgeModelById,
  listEdgeModelIndexIds,
  listEdgeModels,
  saveEdgeModel,
} from '../edgeModelStore';

const model = (
  id: string,
  objectName: string,
  dataSourceId: string,
): EdgeModelDefinition => ({
  id,
  dataSourceId,
  schema: null,
  objectName,
  objectType: 'TABLE',
  sequelize: { modelName: objectName, tableName: objectName },
  columns: [{
    name: 'id',
    field: 'id',
    dataType: 'string',
    sequelizeType: 'STRING',
    allowNull: false,
    isPrimaryKey: true,
    isForeignKey: false,
  }],
  primaryKey: 'id',
  associations: [],
  schemaFingerprint: 'fp',
  readOnly: false,
  labels: { title: objectName },
  status: 'ready',
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
});

describe('edgeModelStore local overlay', () => {
  beforeEach(() => {
    fs.rmSync(dirs.root, { recursive: true, force: true });
  });

  afterEach(() => {
    fs.rmSync(dirs.root, { recursive: true, force: true });
  });

  it('stores new models for a local-only data source in the gitignored overlay', () => {
    const saved = saveEdgeModel(model('em_aabbccddeeff0011', 'vertical_members', 'ds_local_only'));
    expect(saved.id).toBe('em_aabbccddeeff0011');
    expect(fs.existsSync(path.join(dirs.overlay, 'em_aabbccddeeff0011.json'))).toBe(true);
    expect(fs.existsSync(path.join(dirs.tracked, 'em_aabbccddeeff0011.json'))).toBe(false);
    expect(fs.existsSync(path.join(dirs.tracked, 'index.json'))).toBe(false);
    expect(JSON.parse(fs.readFileSync(path.join(dirs.overlay, 'index.json'), 'utf8')).models).toEqual([
      { id: 'em_aabbccddeeff0011', fileName: 'em_aabbccddeeff0011.json' },
    ]);
    expect(getEdgeModelById('em_aabbccddeeff0011')?.objectName).toBe('vertical_members');
    expect(listEdgeModels().map((item) => item.id)).toEqual(['em_aabbccddeeff0011']);
  });

  it('keeps new product models and already-tracked ids in the committed tree', () => {
    const product = saveEdgeModel(model('em_product00112233', 'base_users', 'ds_default_local'));
    expect(fs.existsSync(path.join(dirs.tracked, `${product.id}.json`))).toBe(true);
    expect(fs.existsSync(path.join(dirs.overlay, `${product.id}.json`))).toBe(false);

    const ops = saveEdgeModel(model('em_ops_jobs', 'base_ops_jobs', 'ds_local_only'));
    expect(fs.existsSync(path.join(dirs.tracked, 'em_ops_jobs.json'))).toBe(true);

    const firstUpdatedAt = JSON.parse(fs.readFileSync(path.join(dirs.tracked, 'index.json'), 'utf8')).updatedAt as string;
    saveEdgeModel({ ...ops, labels: { title: 'Jobs' } });
    const indexAfter = JSON.parse(fs.readFileSync(path.join(dirs.tracked, 'index.json'), 'utf8')) as {
      updatedAt: string;
      models: Array<{ id: string }>;
    };
    expect(indexAfter.updatedAt).toBe(firstUpdatedAt);
    expect(indexAfter.models.map((item) => item.id).sort()).toEqual(['em_ops_jobs', 'em_product00112233'].sort());
    expect(listEdgeModelIndexIds().sort()).toEqual(['em_ops_jobs', 'em_product00112233'].sort());
  });

  it('merges overlay and tracked models, and deletes from the layer that owns the id', () => {
    saveEdgeModel(model('em_tracked00112233', 'base_users', 'ds_default_local'));
    saveEdgeModel(model('em_local0011223344', 'vertical_members', 'ds_local_only'));
    expect(listEdgeModels().map((item) => item.id).sort()).toEqual([
      'em_local0011223344',
      'em_tracked00112233',
    ]);
    expect(deleteEdgeModel('em_local0011223344')).toBe(true);
    expect(getEdgeModelById('em_local0011223344')).toBeNull();
    expect(getEdgeModelById('em_tracked00112233')?.objectName).toBe('base_users');
    expect(fs.existsSync(path.join(dirs.overlay, 'em_local0011223344.json'))).toBe(false);
  });
});
