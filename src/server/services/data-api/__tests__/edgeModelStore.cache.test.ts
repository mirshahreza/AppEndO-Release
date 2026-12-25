import fs from 'node:fs';
import path from 'node:path';
import { Sequelize } from 'sequelize';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EdgeModelDefinition } from '../../../../shared/api/contracts/data-api';

const dirs = vi.hoisted(() => {
  const nodePath = require('node:path') as typeof import('node:path');
  const nodeOs = require('node:os') as typeof import('node:os');
  const root = nodePath.join(nodeOs.tmpdir(), `appendo-edge-model-cache-${process.pid}`);
  return { root, tracked: nodePath.join(root, 'edge-models'), overlay: nodePath.join(root, 'local'), temp: nodePath.join(root, 'temp') };
});
vi.mock('../../../../core/runtime/runtimePaths', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../core/runtime/runtimePaths')>();
  return {
    ...actual,
    runtimeDirs: {
      ...actual.runtimeDirs,
      edgeModels: dirs.tracked,
      edgeModelsLocal: dirs.overlay,
      edgeModelsLocks: path.join(dirs.tracked, 'locks'),
      edgeModelsLocalLocks: path.join(dirs.overlay, 'locks'),
      workspaceTemp: dirs.temp,
    },
    EDGE_MODELS_INDEX_PATH: path.join(dirs.tracked, 'index.json'),
    EDGE_MODELS_LOCAL_INDEX_PATH: path.join(dirs.overlay, 'index.json'),
  };
});

import { deleteEdgeModel, getEdgeModelById, getSharedEdgeModelById, listEdgeModels, saveEdgeModel } from '../edgeModelStore';
import { loadAssociationContext } from '../sequelize/associationRegistry';
import { EdgeSequelizeFactory, resetEdgeSequelizeFactoryCache } from '../sequelize/edgeSequelizeFactory';

const model = (id: string, title: string, target?: string): EdgeModelDefinition => ({
  id,
  dataSourceId: 'ds',
  schema: null,
  objectName: id,
  objectType: 'TABLE',
  sequelize: { modelName: id, tableName: id },
  columns: [{ name: 'id', field: 'id', dataType: 'string', sequelizeType: 'STRING', allowNull: false, isPrimaryKey: true, isForeignKey: false }],
  associations: target ? [{ id: `${id}_${target}`, source: 'manual', kind: 'belongsTo', targetModelId: target, foreignKey: 'id', as: target }] : [],
  primaryKey: 'id',
  readOnly: false,
  labels: { title },
  schemaFingerprint: 'fp',
  status: 'ready',
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
} as unknown as EdgeModelDefinition);

describe('edge model store cache (#326)', () => {
  beforeEach(() => {
    fs.rmSync(dirs.root, { recursive: true, force: true });
    saveEdgeModel(model('em_a', 'A', 'em_b'));
    saveEdgeModel(model('em_b', 'B'));
    saveEdgeModel(model('em_c', 'C'));
  });
  afterAll(() => fs.rmSync(dirs.root, { recursive: true, force: true }));

  it('reads no file on a warm call', () => {
    loadAssociationContext('em_a');
    listEdgeModels();
    const read = vi.spyOn(fs, 'readFileSync');
    expect(loadAssociationContext('em_a').defs.map((def) => def.id)).toEqual(['em_a', 'em_b']);
    expect(listEdgeModels()).toHaveLength(3);
    expect(getEdgeModelById('em_a')?.labels.title).toBe('A');
    expect(read).not.toHaveBeenCalled();
    read.mockRestore();
  });

  it('sees a save, a delete and a write by another process at once', () => {
    listEdgeModels();
    saveEdgeModel(model('em_a', 'X', 'em_b'));
    expect(getEdgeModelById('em_a')?.labels.title).toBe('X');
    const layerDir = [dirs.tracked, dirs.overlay].find((dir) => fs.existsSync(path.join(dir, 'em_b.json')))!;
    fs.writeFileSync(path.join(layerDir, 'em_b.json'), JSON.stringify(model('em_b', 'from outside')));
    expect(getEdgeModelById('em_b')?.labels.title).toBe('from outside');
    deleteEdgeModel('em_c');
    expect(listEdgeModels().map((item) => item.id)).toEqual(['em_a', 'em_b']);
    expect(getEdgeModelById('em_c')).toBeNull();
  });

  it('hands out copies, except to the request path', () => {
    getEdgeModelById('em_a')!.labels.title = 'changed by a caller';
    listEdgeModels()[0]!.labels.title = 'changed by a caller';
    expect(getEdgeModelById('em_a')?.labels.title).toBe('A');
    expect(getSharedEdgeModelById('em_a')).toBe(getSharedEdgeModelById('em_a'));
  });

  it('builds a model graph once until one of its models changes', async () => {
    vi.spyOn(Sequelize.prototype, 'authenticate').mockResolvedValue(undefined as never);
    const file = path.join(dirs.root, 'edge.db');
    const factory = new EdgeSequelizeFactory({
      getDataSources: () => [{ id: 'ds', name: 'ds', type: 'SQL Server', host: 'localhost', port: 1433, database: file, username: 'u', password: 'p' } as never],
    });
    await factory.getOrCreate('ds');
    const graph = () => factory.buildModelGraph(loadAssociationContext('em_a').defs);
    const first = graph();
    expect(graph()).toBe(first);
    saveEdgeModel(model('em_b', 'B2'));
    const second = graph();
    expect(second).not.toBe(first);
    expect(Object.keys(second.get('em_a')!.associations)).toEqual(['em_b']);
    await resetEdgeSequelizeFactoryCache();
    vi.restoreAllMocks();
  });
});
