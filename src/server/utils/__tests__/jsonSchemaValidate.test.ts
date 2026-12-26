import { describe, expect, it } from 'vitest';
import { validateAgainstJsonSchema, validateJsonSchema } from '../jsonSchemaValidate';

describe('validateAgainstJsonSchema', () => {
  it('treats an empty inline schema as imposing no constraints (matches existing corePack placeholder schemas)', () => {
    expect(validateAgainstJsonSchema({ type: 'INLINE', schema: {} }, { anything: 'goes' })).toEqual({ valid: true });
    expect(validateAgainstJsonSchema({ type: 'INLINE', schema: {} }, 42)).toEqual({ valid: true });
  });

  it('validates a value against a real inline schema', () => {
    const schema = { type: 'object', properties: { a: { type: 'number' } }, required: ['a'] };
    expect(validateAgainstJsonSchema({ type: 'INLINE', schema }, { a: 1 })).toEqual({ valid: true });
    const result = validateAgainstJsonSchema({ type: 'INLINE', schema }, { a: 'not a number' });
    expect(result.valid).toBe(false);
    if (result.valid) throw new Error('unreachable');
    expect(result.errors[0]).toContain('/a');
  });

  it('reports SCHEMA_REF_UNRESOLVED for REF schemas (no schema registry exists in this repo)', () => {
    const result = validateAgainstJsonSchema({ type: 'REF', ref: 'some://schema' }, {});
    expect(result.valid).toBe(false);
    if (result.valid) throw new Error('unreachable');
    expect(result.errors[0]).toContain('SCHEMA_REF_UNRESOLVED');
  });

  it('reports SCHEMA_INVALID instead of throwing on an uncompilable schema', () => {
    const result = validateAgainstJsonSchema({ type: 'INLINE', schema: { type: 'not-a-real-type' } }, {});
    expect(result.valid).toBe(false);
  });
});

describe('schemas from outside (#327 R7)', () => {
  it('runs patterns in linear time, in properties and property names too', () => {
    const attack = `${'a'.repeat(40)}!`;
    const started = Date.now();
    expect(validateJsonSchema({ type: 'string', pattern: '^(a+)+$' }, attack).valid).toBe(false);
    expect(validateJsonSchema({ type: 'string', pattern: '^(a+)+$' }, 'aaaa').valid).toBe(true);
    expect(validateJsonSchema({ patternProperties: { '^(a+)+$': { type: 'number' } } }, { [attack]: 'x' }).valid).toBe(true);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it('keeps unicode patterns and formats working', () => {
    expect(validateJsonSchema({ pattern: '^\\p{L}+$' }, 'سلام')).toEqual({ valid: true });
    expect(validateJsonSchema({ pattern: '^\\d{4}/\\d{2}$' }, '1405/10')).toEqual({ valid: true });
    expect(validateJsonSchema({ type: 'string', format: 'email' }, 'a@example.test')).toEqual({ valid: true });
    expect(validateJsonSchema({ type: 'string', format: 'email' }, 'nope').valid).toBe(false);
    expect(validateJsonSchema({ type: 'string', format: 'date-time' }, '2026-01-02T03:04:05Z')).toEqual({ valid: true });
  });

  it('finds equal items whatever the order of their keys', () => {
    const schema = { type: 'array', uniqueItems: true };
    expect(validateJsonSchema(schema, [{ a: 1, b: { c: 2, d: 3 } }, { b: { d: 3, c: 2 }, a: 1 }])).toEqual({ valid: false, errors: ['/ must NOT have duplicate items'] });
    expect(validateJsonSchema(schema, [1, '1', null, 'null', [1, 2], [2, 1], { a: 1 }, { a: '1' }])).toEqual({ valid: true });
    expect(validateJsonSchema({ type: 'array', uniqueItems: false }, [1, 1])).toEqual({ valid: true });
  });

  it('says SCHEMA_INVALID for a pattern RE2 does not have', () => {
    for (const pattern of ['^(?=a)a', '(?<!a)b', '(a)\\1']) {
      const result = validateJsonSchema({ type: 'string', pattern }, 'a');
      expect(result).toMatchObject({ valid: false, errors: [expect.stringMatching(/^SCHEMA_INVALID: Invalid regular expression/)] });
    }
  });

  it('keeps schemas with the same $id apart, and works after old ones are dropped', () => {
    expect(validateJsonSchema({ $id: 'https://example.test/same', type: 'string' }, 'x').valid).toBe(true);
    expect(validateJsonSchema({ $id: 'https://example.test/same', type: 'number' }, 'x').valid).toBe(false);
    for (let index = 0; index < 220; index += 1) {
      expect(validateJsonSchema({ type: 'string', pattern: `^a${index}$` }, `a${index}`).valid).toBe(true);
    }
    expect(validateJsonSchema({ type: 'string', pattern: '^a0$' }, 'a0').valid).toBe(true);
    expect(validateJsonSchema({ type: 'string', pattern: '^a0$' }, 'a1').valid).toBe(false);
  });
});
