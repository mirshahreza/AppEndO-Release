import { Validator, type OutputUnit, type Schema } from '@cfworker/json-schema';
import processRawValidationErrors, { type RawValidationErrorsType } from '@rjsf/validator-ajv8/lib/processRawValidationErrors.js';
import { ROOT_SCHEMA_PREFIX, withIdRefPrefix, type RJSFSchema, type ValidatorType } from '@rjsf/utils';

/**
 * #327 C5 — the form validator of the Inbox. The one that comes with the form library (ajv) builds a
 * function from text for each schema, which the content policy blocks in the browser. This one reads the
 * schema instead, and gives the same errors in the same words. The server still checks with ajv.
 */

type JsonObject = Record<string, unknown>;
type AjvError = NonNullable<RawValidationErrorsType['errors']>[number];

const isObject = (value: unknown): value is JsonObject => typeof value === 'object' && value !== null && !Array.isArray(value);

/** A form keeps an emptied field as `undefined`; JSON has no such value, and the library refuses it. */
const toJson = <T>(value: T): T => JSON.parse(JSON.stringify(value) ?? 'null') as T;

const decodePointer = (part: string): string => decodeURIComponent(part).replace(/~1/g, '/').replace(/~0/g, '~');
const pointerParts = (pointer: string): string[] => pointer.split('/').slice(1).map(decodePointer);

const followPointer = (root: unknown, parts: string[]): unknown => {
  let current: unknown = root;
  for (const part of parts) {
    if (part === '$ref' && isObject(current) && typeof current.$ref === 'string') {
      current = current.$ref.startsWith('#') ? followPointer(root, pointerParts(current.$ref)) : undefined;
    } else {
      current = typeof current === 'object' && current !== null ? (current as JsonObject)[part] : undefined;
    }
  }
  return current;
};

/** These only say that something inside them failed; the inner error is listed too. */
const WRAPPERS = new Set(['$ref', '$recursiveRef', 'allOf', 'properties', 'patternProperties', 'items', 'prefixItems', 'additionalItems', 'dependentSchemas']);

const MESSAGES: Record<string, (value: unknown) => string> = {
  type: (value) => `must be ${Array.isArray(value) ? value.join(',') : String(value)}`,
  enum: () => 'must be equal to one of the allowed values',
  const: () => 'must be equal to constant',
  minLength: (value) => `must NOT have fewer than ${String(value)} characters`,
  maxLength: (value) => `must NOT have more than ${String(value)} characters`,
  minimum: (value) => `must be >= ${String(value)}`,
  maximum: (value) => `must be <= ${String(value)}`,
  exclusiveMinimum: (value) => `must be > ${String(value)}`,
  exclusiveMaximum: (value) => `must be < ${String(value)}`,
  multipleOf: (value) => `must be multiple of ${String(value)}`,
  pattern: (value) => `must match pattern "${String(value)}"`,
  format: (value) => `must match format "${String(value)}"`,
  minItems: (value) => `must NOT have fewer than ${String(value)} items`,
  maxItems: (value) => `must NOT have more than ${String(value)} items`,
  minProperties: (value) => `must NOT have fewer than ${String(value)} properties`,
  maxProperties: (value) => `must NOT have more than ${String(value)} properties`,
  anyOf: () => 'must match a schema in anyOf',
  oneOf: () => 'must match exactly one schema in oneOf',
  not: () => 'must NOT be valid',
  propertyNames: () => 'property name must be valid',
};

const quotedNames = (text: string): string[] => [...text.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((match) => match[1] ?? '');

const toAjvErrors = (schema: RJSFSchema, unit: OutputUnit, all: readonly OutputUnit[]): AjvError[] => {
  const { keyword, keywordLocation, error } = unit;
  const parts = pointerParts(keywordLocation);
  const value = followPointer(schema, parts);
  const base = {
    keyword,
    instancePath: decodeURI(unit.instanceLocation.slice(1)),
    schemaPath: keywordLocation,
    parentSchema: followPointer(schema, parts.slice(0, -1)) as AjvError['parentSchema'],
    params: {},
  };
  if (WRAPPERS.has(keyword)) return [];
  if (keyword === 'required') {
    const missingProperty = quotedNames(error)[0] ?? '';
    return [{ ...base, params: { missingProperty }, message: `must have required property '${missingProperty}'` }];
  }
  if (keyword === 'dependentRequired' || keyword === 'dependencies') {
    const [property = '', missingProperty] = quotedNames(error);
    return missingProperty === undefined
      ? []
      : [{ ...base, params: { property, missingProperty, deps: missingProperty }, message: `must have property ${missingProperty} when property ${property} is present` }];
  }
  if (keyword === 'additionalProperties' || keyword === 'unevaluatedProperties') {
    const name = quotedNames(error)[0] ?? '';
    return value === false
      ? [{ ...base, params: { [keyword === 'additionalProperties' ? 'additionalProperty' : 'unevaluatedProperty']: name }, message: `must NOT have ${keyword === 'additionalProperties' ? 'additional' : 'unevaluated'} properties` }]
      : [];
  }
  if (keyword === 'false') {
    // Already told by the keyword that holds the `false`.
    const parent = unit.instanceLocation.replace(/\/[^/]*$/, '');
    const told = all.some((other) => other.instanceLocation === parent && /^(additional|unevaluated)Properties$/.test(other.keyword));
    return told ? [] : [{ ...base, keyword: 'false schema', message: 'boolean schema is false' }];
  }
  if (keyword === 'uniqueItems') {
    const [first, second] = error.match(/\d+/g) ?? [];
    return [{ ...base, message: `must NOT have duplicate items (items ## ${first} and ${second} are identical)` }];
  }
  if (keyword === 'if') {
    const branch = error.includes('"then"') ? 'then' : 'else';
    return [{ ...base, params: { failingKeyword: branch }, message: `must match "${branch}" schema` }];
  }
  return [{ ...base, message: MESSAGES[keyword]?.(value) ?? error }];
};

const rawValidation = (schema: RJSFSchema, formData?: unknown): RawValidationErrorsType => {
  try {
    // A copy: the library writes its own marks on the schema.
    const own = toJson(schema);
    const { errors } = new Validator(own as Schema, '2019-09', false).validate(toJson(formData));
    const found = errors.flatMap((unit) => toAjvErrors(own, unit, errors));
    return { errors: found.length > 0 ? found : undefined };
  } catch (error) {
    return { validationError: error instanceof Error ? error : new Error(String(error)) };
  }
};

export const workItemFormValidator: ValidatorType = {
  rawValidation: (schema, formData) => rawValidation(schema, formData) as never,
  validateFormData(formData, schema, customValidate, transformErrors, uiSchema) {
    return processRawValidationErrors(this, rawValidation(schema, formData), formData, schema, customValidate, transformErrors, uiSchema);
  },
  isValid(schema, formData, rootSchema) {
    try {
      // The part of a schema given here points at definitions of the whole schema.
      const validator = new Validator(withIdRefPrefix(toJson(schema)) as Schema, '2019-09');
      validator.addSchema(toJson(rootSchema) as Schema, ROOT_SCHEMA_PREFIX);
      return validator.validate(toJson(formData)).valid;
    } catch {
      return false;
    }
  },
};
