import { describe, expect, it } from 'vitest';
import type { OperationContract } from '../../../../shared/api/contracts/api-catalog/types';
import { canonicalJson, compareContracts, contractHash, operationContract, operationContractHash } from '../operationContract';
import type { OperationDefinition } from '../operationRegistry';

const operation: OperationDefinition = {
  id: 'core.items.update',
  catalogId: 'core',
  routes: [{ method: 'PATCH', path: '/api/items/:id' }],
  summary: 'Updates an item.',
  purpose: 'Change an item.',
  titleKey: 'apiCatalog.ops.core.items.update.title',
  examplesKey: 'apiCatalog.ops.core.items.update.examples',
  input: {
    type: 'object',
    properties: {
      id: { type: 'integer', description: 'Item id.' },
      status: { type: 'string', description: 'New status.', enum: ['open', 'closed'] },
      tags: { type: 'array', description: 'Tags.', items: { type: 'string' } },
    },
    required: ['id'],
    additionalProperties: false,
  },
  risk: 'write',
};

const contract = operationContract(operation);
const field = (name: string) => contract.fields.find((item) => item.name === name)!;
const withFields = (fields: OperationContract['fields']): OperationContract => ({ ...contract, fields });
const replaceField = (name: string, next: OperationContract['fields'][number] | null): OperationContract => withFields(
  contract.fields.flatMap((item) => (item.name === name ? (next ? [next] : []) : [item])),
);

describe('operation contract (#31 decision 25)', () => {
  it('keeps id, route shapes, risk and the input fields (name, type, items, enum, required)', () => {
    expect(contract).toEqual({
      id: 'core.items.update',
      routes: ['PATCH /api/items/:'],
      risk: 'write',
      fields: [
        { name: 'id', type: 'integer', required: true },
        { name: 'status', type: 'string', enum: ['closed', 'open'], required: false },
        { name: 'tags', type: 'array', items: 'string', required: false },
      ],
    });
    expect(operationContractHash(operation)).toMatch(/^[0-9a-f]{16}$/);
  });

  it('the hash does not depend on key or enum order', () => {
    const reordered: OperationDefinition = {
      ...operation,
      input: {
        additionalProperties: false,
        required: ['id'],
        type: 'object',
        properties: {
          tags: { items: { type: 'string' }, description: 'Tags.', type: 'array' },
          status: { enum: ['closed', 'open'], description: 'New status.', type: 'string' },
          id: { description: 'Item id.', type: 'integer' },
        },
      },
    };
    expect(operationContractHash(reordered)).toBe(operationContractHash(operation));
    expect(canonicalJson({ b: 1, a: { d: 2, c: 3 } })).toBe('{"a":{"c":3,"d":2},"b":1}');
  });

  it('ignores description, summary and purpose changes, and parameter names in the route', () => {
    const reworded: OperationDefinition = {
      ...operation,
      summary: 'Changes an item.',
      purpose: 'Edit an item.',
      routes: [{ method: 'PATCH', path: '/api/items/:itemId' }],
      input: {
        ...operation.input,
        properties: { ...operation.input.properties, id: { type: 'integer', description: 'The id of the item.' } },
      },
    };
    expect(operationContractHash(reworded)).toBe(operationContractHash(operation));
  });

  it('changes the hash when the contract changes', () => {
    expect(contractHash({ ...contract, risk: 'sensitive' })).not.toBe(contractHash(contract));
  });
});

describe('compareContracts', () => {
  it('no change: nothing breaking, nothing additive', () => {
    expect(compareContracts(contract, contract)).toEqual({ breaking: [], additive: [] });
  });

  it.each<[string, OperationContract, string]>([
    ['route changed', { ...contract, routes: ['PUT /api/items/:'] }, 'route PATCH /api/items/: removed'],
    ['field removed', replaceField('tags', null), 'field tags removed'],
    ['type changed', replaceField('id', { name: 'id', type: 'string', required: true }), 'field id type changed from integer to string'],
    ['item type changed', replaceField('tags', { name: 'tags', type: 'array', items: 'integer', required: false }), 'field tags item type changed from string to integer'],
    ['enum narrowed', replaceField('status', { name: 'status', type: 'string', enum: ['open'], required: false }), 'field status no longer allows closed'],
    ['enum added', replaceField('tags', { name: 'tags', type: 'array', items: 'string', enum: ['a'], required: false }), 'field tags now allows only a'],
    ['became required', replaceField('status', { ...field('status'), required: true }), 'field status became required'],
    ['new required field', withFields([...contract.fields, { name: 'zone', type: 'string', required: true }]), 'new required field zone'],
    ['risk raised', { ...contract, risk: 'sensitive' }, 'risk raised from write to sensitive'],
  ])('breaking: %s', (_name, next, expected) => {
    expect(compareContracts(contract, next).breaking).toContain(expected);
  });

  it.each<[string, OperationContract, string]>([
    ['new optional field', withFields([...contract.fields, { name: 'note', type: 'string', required: false }]), 'new optional field note'],
    ['enum widened', replaceField('status', { name: 'status', type: 'string', enum: ['archived', 'closed', 'open'], required: false }), 'field status now also allows archived'],
    ['enum dropped', replaceField('status', { name: 'status', type: 'string', required: false }), 'field status no longer limits its values'],
    ['became optional', replaceField('id', { name: 'id', type: 'integer', required: false }), 'field id became optional'],
    ['risk lowered', { ...contract, risk: 'read' }, 'risk lowered from write to read'],
  ])('additive: %s', (_name, next, expected) => {
    const result = compareContracts(contract, next);
    expect(result.breaking).toEqual([]);
    expect(result.additive).toContain(expected);
  });
});
