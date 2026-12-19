import { createHash } from 'node:crypto';
import {
  compareRisk,
  type OperationContract,
  type OperationContractField,
  type OperationDescription,
} from '../../../shared/api/contracts/api-catalog/types';
import { routeShapeKey } from '../../../shared/api/contracts/api-catalog/routeShape';

/**
 * #31 Phase 2, decision 25 — operation versioning. An operation id is stable: a breaking change
 * to its contract means a new operation id. The contract is what a saved reference depends on
 * (id, routes, risk, input fields with type, enum and required); texts such as summary and field
 * descriptions are not part of it, so rewording never breaks anything.
 */

export const CONTRACT_HASH_LENGTH = 16;

/** The canonical contract of an operation: stable however the declaration orders its keys. */
export const operationContract = (operation: Pick<OperationDescription, 'id' | 'routes' | 'risk' | 'input'>): OperationContract => {
  const required = new Set(operation.input.required ?? []);
  const fields: OperationContractField[] = Object.keys(operation.input.properties)
    .sort()
    .map((name) => {
      const property = operation.input.properties[name]!;
      return {
        name,
        type: property.type,
        ...(property.items ? { items: property.items.type } : {}),
        ...(property.enum ? { enum: [...property.enum].sort((a, b) => String(a).localeCompare(String(b))) } : {}),
        required: required.has(name),
      };
    });
  return {
    id: operation.id,
    routes: [...new Set(operation.routes.map((route) => routeShapeKey(route.method, route.path)))].sort(),
    risk: operation.risk,
    fields,
  };
};

/** JSON with object keys sorted at every depth; arrays keep their order. */
export const canonicalJson = (value: unknown): string => {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`).join(',')}}`;
};

export const contractHash = (contract: OperationContract): string => (
  createHash('sha256').update(canonicalJson(contract)).digest('hex').slice(0, CONTRACT_HASH_LENGTH)
);

export const operationContractHash = (operation: Pick<OperationDescription, 'id' | 'routes' | 'risk' | 'input'>): string => (
  contractHash(operationContract(operation))
);

export type ContractComparison = { breaking: string[]; additive: string[] };

const enumText = (values: readonly (string | number)[]): string => values.map(String).join(', ');

/**
 * What changed from the contract a reference was saved against to the current one. Breaking: the
 * id or a route changed, a field was removed, its type or item type changed, its enum was narrowed
 * or added, it became required, a new required field, the risk was raised. Additive: a new
 * optional field, an enum widened or dropped, a field became optional, the risk was lowered.
 */
export const compareContracts = (previous: OperationContract, current: OperationContract): ContractComparison => {
  const breaking: string[] = [];
  const additive: string[] = [];
  if (previous.id !== current.id) breaking.push(`id changed from ${previous.id} to ${current.id}`);
  const currentRoutes = new Set(current.routes);
  const previousRoutes = new Set(previous.routes);
  for (const route of previous.routes) if (!currentRoutes.has(route)) breaking.push(`route ${route} removed`);
  for (const route of current.routes) if (!previousRoutes.has(route)) breaking.push(`route ${route} added`);
  const riskOrder = compareRisk(current.risk, previous.risk);
  if (riskOrder > 0) breaking.push(`risk raised from ${previous.risk} to ${current.risk}`);
  if (riskOrder < 0) additive.push(`risk lowered from ${previous.risk} to ${current.risk}`);

  const currentFields = new Map(current.fields.map((field) => [field.name, field]));
  const previousFields = new Map(previous.fields.map((field) => [field.name, field]));
  for (const before of previous.fields) {
    const after = currentFields.get(before.name);
    if (!after) {
      breaking.push(`field ${before.name} removed`);
      continue;
    }
    if (before.type !== after.type) breaking.push(`field ${before.name} type changed from ${before.type} to ${after.type}`);
    if ((before.items ?? null) !== (after.items ?? null)) {
      breaking.push(`field ${before.name} item type changed from ${before.items ?? 'none'} to ${after.items ?? 'none'}`);
    }
    if (before.enum && after.enum) {
      const removed = before.enum.filter((value) => !after.enum!.includes(value));
      const added = after.enum.filter((value) => !before.enum!.includes(value));
      if (removed.length > 0) breaking.push(`field ${before.name} no longer allows ${enumText(removed)}`);
      if (added.length > 0) additive.push(`field ${before.name} now also allows ${enumText(added)}`);
    } else if (!before.enum && after.enum) {
      breaking.push(`field ${before.name} now allows only ${enumText(after.enum)}`);
    } else if (before.enum && !after.enum) {
      additive.push(`field ${before.name} no longer limits its values`);
    }
    if (!before.required && after.required) breaking.push(`field ${before.name} became required`);
    if (before.required && !after.required) additive.push(`field ${before.name} became optional`);
  }
  for (const after of current.fields) {
    if (previousFields.has(after.name)) continue;
    if (after.required) breaking.push(`new required field ${after.name}`);
    else additive.push(`new optional field ${after.name}`);
  }
  return { breaking, additive };
};
