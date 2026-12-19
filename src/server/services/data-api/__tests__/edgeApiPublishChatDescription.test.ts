import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EdgeApiDefinition, EdgeApiOperation, EdgeModelDefinition } from '../../../../shared/api/contracts/data-api';
import type { ChatDescription } from '../../../../shared/api/contracts/api-catalog/chatDescription';

/** #31 Phase 2 (decision 13) — publishing a Data API from the builder needs each endpoint's chat description. */

const model = {
  id: 'model-customers',
  dataSourceId: 'ds-1',
  objectName: 'Customers',
  objectType: 'TABLE',
  schema: null,
  sequelize: { modelName: 'Customers', tableName: 'Customers' },
  primaryKey: 'Id',
  columns: [
    { name: 'Id', field: 'Id', dataType: 'int', sequelizeType: 'INTEGER', allowNull: false, isPrimaryKey: true, isForeignKey: false },
    { name: 'Title', field: 'Title', dataType: 'nvarchar', sequelizeType: 'STRING', allowNull: false, isPrimaryKey: false, isForeignKey: false },
  ],
  associations: [],
} as unknown as EdgeModelDefinition;

const chatDescription: ChatDescription = {
  summary: 'Adds a customer.',
  purpose: 'Use it to register a new customer of the shop.',
  title: { en: 'Add customer', fa: 'افزودن مشتری', ar: 'إضافة عميل' },
  examples: { en: ['add customer Ali'], fa: ['مشتری علی را اضافه کن', 'یک مشتری جدید بساز'], ar: ['أضف العميل علي'] },
};

const operation = (patch: Partial<EdgeApiOperation> = {}): EdgeApiOperation => ({
  id: 'op_create_ab12',
  method: 'POST',
  kind: 'create',
  pathPattern: '/api/customers/create',
  enabled: true,
  ...patch,
});

let stored: EdgeApiDefinition;

vi.mock('../edgeApiStore', () => ({
  getEdgeApiDefinitionById: vi.fn(() => stored),
  listEdgeApiDefinitions: vi.fn(() => [stored]),
  saveEdgeApiDefinition: vi.fn((definition: EdgeApiDefinition) => definition),
}));

vi.mock('../edgeModelStore', () => ({
  getEdgeModelById: vi.fn(() => model),
}));

const publishEdgeApiDefinition = vi.hoisted(() => vi.fn((id: string) => ({ id })));

vi.mock('../edgeApiPublisher', () => ({
  publishEdgeApiDefinition,
  unpublishEdgeApiDefinition: vi.fn(),
  createEdgeApiDefinitionDraft: vi.fn(),
  deleteEdgeApiDefinitionById: vi.fn(),
}));

import { EdgeApiService } from '../edgeApiService';
import { DataApiExecutor } from '../dataApiExecutor';

const definition = (operations: EdgeApiOperation[]): EdgeApiDefinition => ({
  id: 'def-1',
  edgeModelId: model.id,
  key: 'customers',
  label: 'Customers',
  basePath: '/api/customers',
  operations,
  accessControl: { allowRoles: [], allowUsers: [], denyRoles: [], denyUsers: [] },
  openapi: { tags: [] },
  publishedAt: null,
  version: 1,
  runtime: { useGlobalConfig: false },
} as EdgeApiDefinition);

describe('EdgeApiService.publish — chat description (#31 decision 13)', () => {
  const service = new EdgeApiService(new DataApiExecutor({ getDataSources: () => [] }));

  beforeEach(() => {
    publishEdgeApiDefinition.mockClear();
  });

  it('refuses with the problems of each endpoint that fails the bar', () => {
    stored = definition([operation(), operation({ id: 'op_off', enabled: false, pathPattern: '/api/customers/off' })]);
    let error: unknown;
    try {
      service.publish('def-1');
    } catch (caught) {
      error = caught;
    }
    expect(error).toMatchObject({ statusCode: 400 });
    expect((error as Error).message).toContain('POST /api/customers/create: no summary');
    expect((error as Error).message).not.toContain('/api/customers/off');
    expect(publishEdgeApiDefinition).not.toHaveBeenCalled();
  });

  it('publishes when every enabled endpoint is described; routines are not catalog operations', () => {
    stored = definition([
      operation({ chatDescription }),
      operation({ id: 'op_routine', kind: 'routine', pathPattern: '/api/customers/run' }),
    ]);
    expect(service.publish('def-1')).toEqual({ id: 'def-1' });
    expect(publishEdgeApiDefinition).toHaveBeenCalledWith('def-1');
  });
});
