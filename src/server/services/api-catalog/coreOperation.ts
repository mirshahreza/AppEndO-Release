import { BUILT_IN_CATALOG_ID } from '../../../shared/api/contracts/api-catalog/types';
import type { OperationDefinition } from './operationRegistry';

/** #321 — an operation of the built-in `core` catalog; title and examples come from `apiCatalog.ops.<id>.*`. */
export const coreOperation = (
  id: string,
  rest: Omit<OperationDefinition, 'id' | 'catalogId' | 'titleKey' | 'examplesKey'>,
): OperationDefinition => ({
  id,
  catalogId: BUILT_IN_CATALOG_ID,
  titleKey: `apiCatalog.ops.${id}.title`,
  examplesKey: `apiCatalog.ops.${id}.examples`,
  ...rest,
});

/** Input with no fields. */
export const NO_INPUT = { type: 'object', properties: {}, additionalProperties: false } as const;
