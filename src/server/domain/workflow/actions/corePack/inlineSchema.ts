import type { JsonSchemaRefOrInline, JsonValue } from '../../awm/types';

/**
 * Inline JSON schema for a core action definition. Schema literals may carry optional keys
 * (`required?: string[]`), which `JsonValue` does not allow under strictNullChecks; the schema is
 * only serialized as JSON, so it is typed as `JsonValue` here once instead of in every pack file.
 */
export const inlineSchema = (schema: unknown = {}): Extract<JsonSchemaRefOrInline, { type: 'INLINE' }> => ({
  type: 'INLINE',
  schema: schema as JsonValue,
});
