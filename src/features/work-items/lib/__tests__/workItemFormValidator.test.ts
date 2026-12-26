import type { RJSFSchema } from '@rjsf/utils';
import ajvValidator from '@rjsf/validator-ajv8';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { workItemFormValidator } from '../workItemFormValidator';

/** Each schema with values that pass and fail; ajv, which the server uses, is the reference. */
const CASES: Array<[string, RJSFSchema, unknown[]]> = [
  ['required, types and titles', {
    type: 'object',
    required: ['approved', 'name'],
    properties: { approved: { type: 'boolean', title: 'Approved' }, name: { type: 'string', title: 'Name' }, age: { type: ['integer', 'null'] } },
  }, [{}, { approved: 'yes', name: 1, age: 1.5 }, { approved: true, name: 'a', age: null }, { approved: true, name: undefined }, undefined, null, 'text']],
  ['text limits', {
    type: 'object',
    properties: {
      code: { type: 'string', minLength: 2, maxLength: 3, pattern: '^[A-Z]+$' },
      mail: { type: 'string', format: 'email', title: 'Email' },
      day: { type: 'string', format: 'date' },
      level: { type: 'string', enum: ['LOW', 'HIGH'] },
      kind: { const: 'x' },
    },
  }, [{ code: 'a', mail: 'no', day: '2026-13-01', level: 'MID', kind: 'y' }, { code: 'ABCD' }, { code: 'AB', mail: 'a@b.co', day: '2026-12-26', level: 'LOW', kind: 'x' }]],
  ['number limits', {
    type: 'object',
    properties: { a: { type: 'number', minimum: 1, maximum: 5 }, b: { type: 'number', exclusiveMinimum: 1, exclusiveMaximum: 5 }, c: { type: 'number', multipleOf: 0.01 } },
  }, [{ a: 0, b: 1, c: 0.015 }, { a: 6, b: 5, c: 19.99 }, { a: 1, b: 2, c: 1 }]],
  ['lists', {
    type: 'object',
    properties: { rows: { type: 'array', minItems: 2, maxItems: 3, uniqueItems: true, items: { type: 'object', required: ['id'], properties: { id: { type: 'integer' } } } } },
  }, [{ rows: [] }, { rows: [{ id: 'x' }, {}] }, { rows: [{ id: 1 }, { id: 1 }] }, { rows: [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }] }, { rows: [{ id: 1 }, { id: 2 }] }]],
  ['closed objects', {
    type: 'object', additionalProperties: false, minProperties: 1, maxProperties: 2, properties: { a: { type: 'string' } },
  }, [{}, { a: 1, z: 1 }, { a: 'x' }, { a: 'x', b: 1, c: 2 }]],
  ['typed extra properties', { type: 'object', additionalProperties: { type: 'number' } }, [{ a: 'x' }, { a: 1 }]],
  ['shared definitions and odd names', {
    type: 'object',
    definitions: { address: { type: 'object', title: 'Address', required: ['zip'], properties: { zip: { type: 'string', minLength: 5 } } } },
    properties: { home: { $ref: '#/definitions/address' }, 'a/b ~c': { type: 'string' } },
  }, [{ home: {} }, { home: { zip: '1' }, 'a/b ~c': 1 }, { home: { zip: '12345' } }]],
  ['conditions', {
    type: 'object',
    properties: { status: { type: 'string' }, reason: { type: 'string' } },
    if: { required: ['status'], properties: { status: { const: 'REJECTED' } } },
    then: { required: ['reason'] },
    else: { properties: { reason: { maxLength: 1 } } },
  }, [{ status: 'REJECTED' }, { status: 'OK', reason: 'long' }, { status: 'REJECTED', reason: 'because' }]],
  ['choices', {
    type: 'object',
    properties: { v: { anyOf: [{ type: 'string' }, { type: 'number', minimum: 3 }] }, w: { oneOf: [{ type: 'number', minimum: 1 }, { type: 'number', maximum: 5 }] }, n: { not: { type: 'string' } } },
    allOf: [{ required: ['v'] }],
  }, [{}, { v: true, w: 3, n: 'x' }, { v: 1 }, { v: 'x', w: 9, n: 1 }]],
  ['dependencies', { type: 'object', properties: { card: { type: 'string' }, cvc: { type: 'string' } }, dependencies: { card: ['cvc'] } }, [{ card: '1' }, { card: '1', cvc: '2' }]],
];

const summary = (validator: typeof workItemFormValidator, schema: RJSFSchema, value: unknown) => {
  const { errors, errorSchema } = validator.validateFormData(value, schema);
  return { errors: errors.map(({ name, property, message, stack }) => JSON.stringify({ name, property, message, stack })).sort(), fields: JSON.parse(JSON.stringify(errorSchema)) as unknown };
};
const sortedFields = (value: unknown): unknown => (Array.isArray(value)
  ? [...value].sort()
  : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, sortedFields(item)])) : value);

afterEach(() => vi.unstubAllGlobals());

describe('workItemFormValidator (#327 C5)', () => {
  it.each(CASES)('gives the errors of ajv: %s', (_name, schema, values) => {
    for (const value of values) {
      const own = summary(workItemFormValidator, schema, value);
      const reference = summary(ajvValidator as typeof workItemFormValidator, schema, value);
      expect(own.errors, JSON.stringify(value)).toEqual(reference.errors);
      expect(sortedFields(own.fields), JSON.stringify(value)).toEqual(sortedFields(reference.fields));
      expect(workItemFormValidator.isValid(schema, value, schema), JSON.stringify(value)).toBe(ajvValidator.isValid(schema, value, schema));
    }
  });

  it('finds definitions of the whole schema for a part of it, and does not change either', () => {
    const root: RJSFSchema = Object.freeze({ definitions: Object.freeze({ zip: Object.freeze({ type: 'string' as const, minLength: 5 }) }) });
    const part: RJSFSchema = Object.freeze({ $ref: '#/definitions/zip' });
    expect(workItemFormValidator.isValid(part, '12345', root)).toBe(true);
    expect(workItemFormValidator.isValid(part, '1', root)).toBe(false);
  });

  it('reports a schema it cannot read, as ajv does', () => {
    const schema: RJSFSchema = { $ref: '#/definitions/missing' };
    expect(workItemFormValidator.isValid(schema, {}, schema)).toBe(false);
    expect(workItemFormValidator.validateFormData({}, schema).errors).toHaveLength(1);
  });

  it('works where building a function from text is blocked', () => {
    vi.stubGlobal('Function', function blocked() { throw new EvalError('blocked by the content policy'); });
    expect(workItemFormValidator.validateFormData({}, { type: 'object', required: ['a'] }).errors).toHaveLength(1);
  });
});
