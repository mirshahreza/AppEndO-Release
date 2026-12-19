import type { DescriptionProblem } from '../../../shared/api/contracts/api-catalog/chatDescription';
import type { EdgeApiDefinition, EdgeApiOperation, EdgeModelDefinition } from '../../../shared/api/contracts/data-api';
import { buildDataApiManagedFunctionMetadata } from '../../../shared/api/openapi/buildDataApiFunctionMetadata';
import {
  buildDataApiManagedFunctionFolder,
  buildDataApiManagedFunctionName,
} from '../../../shared/lib/dataApiManagedFunctions';
import { buildDataApiPublishedRouteCode } from '../data-api/dataApiRouteCodegen';
import { applyDerivedMetadataToManagedFunction } from '../functionDerivedMetadata.service';
import { HttpError } from '../../errors/HttpError';
import {
  chatDescriptionProblems,
  deriveRuntimeOperationParts,
  type RuntimeOperationParts,
} from './runtimeOperations';

/**
 * #31 Phase 2 (decision 13) — the builders refuse to save a runtime API whose derived operation
 * fails the description bar, and the draft route builds the same operation for the assistant.
 * Both derive it exactly as the runtime catalog does (`runtimeOperations.ts`).
 */

const serializeMetadata = (value: unknown): string | null => {
  if (value === undefined || value === null || value === '') return null;
  return typeof value === 'string' ? value : JSON.stringify(value);
};

/** The operation a Server Function would be. Null when it is none (e.g. a Data API function). */
export const serverFunctionOperationParts = (fn: {
  name: string;
  folder: string;
  method: string;
  path: string;
  engineType: string;
  /** Metadata with derived doc hints (as stored). */
  metadataJson: string | null;
}): RuntimeOperationParts | null => deriveRuntimeOperationParts({
  id: `${fn.folder}.${fn.name}`,
  name: fn.name,
  folder: fn.folder,
  method: fn.method,
  path: fn.path,
  engine_type: fn.engineType === 'DATA_API' ? 'DATA_API' : 'SANDBOX_JS',
  metadata_json: fn.metadataJson,
}, { definitionById: () => null, modelById: () => null });

/** A Server Function as the editor holds it (not saved): its doc hints are derived from its code first. */
export const serverFunctionOperationPartsFromItem = (item: Record<string, unknown>): RuntimeOperationParts | null => {
  const method = String(item.method ?? 'GET');
  const path = String(item.path ?? '');
  const derived = applyDerivedMetadataToManagedFunction({
    code: String(item.code ?? ''),
    method,
    path,
    testPayload: typeof item.testPayload === 'string' ? item.testPayload : '{}',
    metadataJson: serializeMetadata(item.metadataJson ?? item.metadata_json),
  });
  return serverFunctionOperationParts({
    name: String(item.name ?? ''),
    folder: String(item.folder ?? ''),
    method,
    path,
    engineType: String(item.engineType ?? item.engine_type ?? 'SANDBOX_JS'),
    metadataJson: derived.metadataJson,
  });
};

/** The operation one Data API endpoint would be once published. Null for kinds the catalog leaves out. */
export const dataApiEndpointOperationParts = (
  definition: EdgeApiDefinition,
  operation: EdgeApiOperation,
  model: EdgeModelDefinition,
): RuntimeOperationParts | null => {
  const code = buildDataApiPublishedRouteCode({ definition, operation, model });
  const folder = buildDataApiManagedFunctionFolder(model.objectName);
  const name = buildDataApiManagedFunctionName(definition, operation);
  return deriveRuntimeOperationParts({
    id: `${folder}.${name}`,
    name,
    folder,
    method: operation.method,
    path: operation.pathPattern,
    engine_type: 'DATA_API',
    metadata_json: buildDataApiManagedFunctionMetadata(definition, operation, model, code),
  }, {
    definitionById: (id) => (id === definition.id ? definition : null),
    modelById: (id) => (id === model.id ? model : null),
  });
};

export const describeProblems = (problems: readonly DescriptionProblem[]): string => (
  problems.map((item) => item.problem).join('; ')
);

/** Refuses (400) a Server Function whose operation fails the bar; the body lists the problems. */
export const assertServerFunctionChatDescription = (parts: RuntimeOperationParts | null): void => {
  if (!parts) return;
  const problems = chatDescriptionProblems(parts.skeleton, parts.chatDescription);
  if (problems.length === 0) return;
  throw new HttpError(400, `The chat description is incomplete: ${describeProblems(problems)}.`, { problems });
};

/** Refuses (400) to publish when an enabled endpoint's operation fails the bar. */
export const assertDataApiChatDescriptions = (
  definition: EdgeApiDefinition,
  operations: readonly EdgeApiOperation[],
  model: EdgeModelDefinition,
): void => {
  const messages: string[] = [];
  const problems: Array<DescriptionProblem & { operationId: string }> = [];
  for (const operation of operations) {
    const parts = dataApiEndpointOperationParts(definition, operation, model);
    if (!parts) continue;
    const found = chatDescriptionProblems(parts.skeleton, parts.chatDescription);
    if (found.length === 0) continue;
    messages.push(`${operation.method} ${operation.pathPattern}: ${describeProblems(found)}`);
    problems.push(...found.map((item) => ({ ...item, operationId: operation.id })));
  }
  if (messages.length > 0) {
    throw new HttpError(400, `The chat description is incomplete. ${messages.join('. ')}.`, { problems });
  }
};
