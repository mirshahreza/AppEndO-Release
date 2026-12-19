import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EdgeModelDefinition } from '../../../../shared/api/contracts/data-api';

/** #31 Phase 4 (decision 16) — the semantic layer is stored in the Edge model file. */

const dirs = vi.hoisted(() => {
  const nodePath = require('node:path') as typeof import('node:path');
  const nodeOs = require('node:os') as typeof import('node:os');
  const root = nodePath.join(nodeOs.tmpdir(), `appendo-edge-model-semantic-${process.pid}`);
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

import { getEdgeModelById, saveEdgeModel } from '../edgeModelStore';
import { EdgeModelService } from '../edgeModelService';
import { takeRuntimeOperationsDirty } from '../../api-catalog/runtimeOperationsFreshness';

const column = (name: string, isPrimaryKey = false): EdgeModelDefinition['columns'][number] => ({
  name,
  field: name,
  dataType: 'int',
  sequelizeType: 'INTEGER',
  allowNull: !isPrimaryKey,
  isPrimaryKey,
  isForeignKey: false,
});

const model = (id: string, objectName: string, columnNames: string[]): EdgeModelDefinition => ({
  id,
  dataSourceId: 'ds_local_only',
  schema: null,
  objectName,
  // A view: column patches do not alter a table, so no database is needed.
  objectType: 'VIEW',
  sequelize: { modelName: objectName, tableName: objectName },
  columns: columnNames.map((name, index) => column(name, index === 0)),
  primaryKey: columnNames[0]!,
  associations: [],
  schemaFingerprint: 'fp',
  readOnly: true,
  labels: { title: objectName },
  status: 'ready',
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
});

const service = () => new EdgeModelService({
  settingsPath: path.join(dirs.root, 'settings.json'),
  edgeDbQuery: vi.fn(),
  getDataSources: () => [],
});

describe('edge model semantic layer storage', () => {
  beforeEach(() => {
    fs.rmSync(dirs.root, { recursive: true, force: true });
    saveEdgeModel(model('em_customers', 'customers', ['id', 'name']));
    saveEdgeModel(model('em_orders', 'orders', ['id', 'customer_id', 'status']));
  });

  afterEach(() => {
    fs.rmSync(dirs.root, { recursive: true, force: true });
  });

  it('round-trips the layer through the model file, normalized, and asks runtime operations to rebuild', async () => {
    takeRuntimeOperationsDirty();
    const saved = await service().updateModel('em_orders', {
      semantic: {
        description: ' One customer order. ',
        synonyms: { fa: ['سفارش', 'سفارش'], en: [] },
        columns: { status: { enumSamples: ['A = active'], personal: false }, customer_id: { personal: true } },
        relationships: [{ column: 'customer_id', references: { model: 'em_customers', column: 'id' } }],
      },
    });
    const expected = {
      description: 'One customer order.',
      synonyms: { fa: ['سفارش'] },
      columns: { status: { enumSamples: ['A = active'] }, customer_id: { personal: true } },
      relationships: [{ column: 'customer_id', references: { model: 'em_customers', column: 'id' } }],
    };
    expect(saved.semantic).toEqual(expected);
    expect(getEdgeModelById('em_orders')?.semantic).toEqual(expected);
    const onDisk = JSON.parse(fs.readFileSync(path.join(dirs.overlay, 'em_orders.json'), 'utf8')) as EdgeModelDefinition;
    expect(onDisk.semantic).toEqual(expected);
    expect(takeRuntimeOperationsDirty()).toBe(true);
  });

  it('keeps the layer when other fields change, and clears it with null', async () => {
    await service().updateModel('em_orders', { semantic: { description: 'Orders.' } });
    const renamed = await service().updateModel('em_orders', { labels: { title: 'Sales orders' } });
    expect(renamed.semantic).toEqual({ description: 'Orders.' });
    const cleared = await service().updateModel('em_orders', { semantic: null });
    expect(cleared).not.toHaveProperty('semantic');
    expect(getEdgeModelById('em_orders')).not.toHaveProperty('semantic');
  });

  it('refuses a layer that names unknown columns or models', async () => {
    await expect(service().updateModel('em_orders', { semantic: { columns: { ghost: { description: 'x' } } } }))
      .rejects.toThrow('Column "ghost" is not a column of this model.');
    await expect(service().updateModel('em_orders', {
      semantic: { relationships: [{ column: 'customer_id', references: { model: 'em_missing', column: 'id' } }] },
    })).rejects.toThrow('Relationship target model "em_missing" was not found.');
    await expect(service().updateModel('em_orders', {
      semantic: { relationships: [{ column: 'customer_id', references: { model: 'em_customers', column: 'nope' } }] },
    })).rejects.toThrow('is not a column of model "em_customers"');
    expect(getEdgeModelById('em_orders')).not.toHaveProperty('semantic');
  });

  it('drops entries for columns a column patch removes', async () => {
    await service().updateModel('em_orders', {
      semantic: {
        description: 'Orders.',
        columns: { status: { description: 'State.' }, customer_id: { description: 'Buyer.' } },
        relationships: [{ column: 'customer_id', references: { model: 'em_customers', column: 'id' } }],
      },
    });
    const current = getEdgeModelById('em_orders')!;
    const updated = await service().updateModel('em_orders', {
      columns: current.columns.filter((item) => item.name !== 'customer_id'),
    });
    expect(updated.semantic).toEqual({ description: 'Orders.', columns: { status: { description: 'State.' } } });
  });
});
