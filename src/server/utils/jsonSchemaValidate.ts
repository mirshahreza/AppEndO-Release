import Ajv, { type ValidateFunction } from 'ajv';
import addFormats from 'ajv-formats';
import { RE2 } from 're2-wasm';

/**
 * Canonical JSON Schema validation primitive for AppEndO. Repository Reality Audit (Workflow
 * Engine Slices 3/5) found no ajv/JSON-Schema-validation dependency anywhere in this repo — this
 * module closes that gap once, platform-wide, so no feature invents its own parallel validator.
 * Mirrors the `JsonSchemaRefOrInline` shape from src/server/domain/workflow/awm/types.ts:
 * `REF` schemas are not resolvable (no schema registry exists anywhere in the repo either — same
 * "no registry" gap shape already documented for Actions/events), so validation against a `REF`
 * honestly reports `SCHEMA_REF_UNRESOLVED` rather than silently passing or guessing.
 *
 * #327 R7: patterns run on RE2, whose time is linear, because a schema's author and the sender of the
 * value are both outside this code. RE2 has no lookahead, lookbehind or back-references: a schema with
 * one is `SCHEMA_INVALID`. `isolateWorkerSource.ts` holds a copy; keep them in step.
 */

const SCHEMA_CACHE_MAX = 200;

/** Equal JSON values give equal text, whatever the order of their keys. */
const canonicalJson = (value: unknown): string => JSON.stringify(value, (_key, item: unknown) => (
  item && typeof item === 'object' && !Array.isArray(item)
    ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => (a < b ? -1 : 1)))
    : item
)) ?? 'undefined';

/** Ajv compares every item with every other: 20,000 objects held the server for 14 seconds. */
const useLinearUniqueItems = (ajv: Ajv): void => {
  ajv.removeKeyword('uniqueItems');
  ajv.addKeyword({
    keyword: 'uniqueItems',
    type: 'array',
    schemaType: 'boolean',
    validate: (isUnique: boolean, items: unknown[]) => !isUnique || new Set(items.map(canonicalJson)).size === items.length,
    error: { message: 'must NOT have duplicate items' },
  });
};

type CompiledSchema = { validate: ValidateFunction; dispose: () => void };
const schemaCache = new Map<string, CompiledSchema>();

const compileSchema = (schema: object): CompiledSchema => {
  const patterns: RE2[] = [];
  const regExp = Object.assign((pattern: string) => {
    const re2 = new RE2(pattern, 'u');
    patterns.push(re2);
    return re2;
  }, { code: 'new RE2' });
  // Patterns live in WebAssembly memory, which is not garbage collected.
  const dispose = () => { for (const re2 of patterns) (re2 as unknown as { wrapper: { delete: () => void } }).wrapper.delete(); };
  try {
    // One instance per schema: a shared one keeps every schema, and an `$id` of one is seen by the others.
    const ajv = new Ajv({ strict: false, allErrors: true, code: { regExp } });
    addFormats(ajv);
    useLinearUniqueItems(ajv);
    return { validate: ajv.compile(schema), dispose };
  } catch (error) {
    dispose();
    throw error;
  }
};

/** Compiled schemas, the least recently used dropped first. */
const compiledSchema = (schema: object): ValidateFunction => {
  const key = JSON.stringify(schema);
  const compiled = schemaCache.get(key) ?? compileSchema(schema);
  schemaCache.delete(key);
  schemaCache.set(key, compiled);
  if (schemaCache.size > SCHEMA_CACHE_MAX) {
    const [oldestKey, oldest] = schemaCache.entries().next().value!;
    schemaCache.delete(oldestKey);
    oldest.dispose();
  }
  return compiled.validate;
};

export type JsonSchemaRefOrInline = { type: 'REF'; ref: string } | { type: 'INLINE'; schema: unknown };

type JsonSchemaValidationResult = { valid: true } | { valid: false; errors: string[] };

/** Core primitive: validates `value` against a raw JSON Schema object. An empty/absent schema (`{}`) imposes no constraints. */
export function validateJsonSchema(schema: unknown, value: unknown): JsonSchemaValidationResult {
  if (schema === null || typeof schema !== 'object' || Object.keys(schema).length === 0) {
    return { valid: true };
  }
  let validate: ValidateFunction;
  try {
    validate = compiledSchema(schema);
  } catch (error) {
    return { valid: false, errors: [`SCHEMA_INVALID: ${error instanceof Error ? error.message : 'could not compile schema'}`] };
  }
  const ok = validate(value);
  if (ok) return { valid: true };
  return { valid: false, errors: (validate.errors ?? []).map((e) => `${e.instancePath || '/'} ${e.message ?? 'is invalid'}`.trim()) };
}

/** Workflow-specific wrapper around `validateJsonSchema` for the `JsonSchemaRefOrInline` shape (doc 05 section 19). */
export function validateAgainstJsonSchema(schemaRef: JsonSchemaRefOrInline, value: unknown): JsonSchemaValidationResult {
  if (schemaRef.type === 'REF') {
    return { valid: false, errors: [`SCHEMA_REF_UNRESOLVED: no schema registry exists to resolve ref "${schemaRef.ref}".`] };
  }
  return validateJsonSchema(schemaRef.schema, value);
}
