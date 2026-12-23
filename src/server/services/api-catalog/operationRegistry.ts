import {
  RUNTIME_CATALOG_ID,
  maxRisk,
  type OperationDescription,
  type OperationHttpMethod,
  type OperationRisk,
} from '../../../shared/api/contracts/api-catalog/types';
import type { FunctionDocAccessPrincipal } from '../../../shared/api/openapi/buildManagedFunctionOpenApi';
import { isForbiddenOperationPath } from './forbiddenSurfaces';
import { findNonOperationRoute } from './nonOperationRoutes';
import { normalizeRouteShape } from '../../../shared/api/contracts/api-catalog/routeShape';

/**
 * #321 — operation registry (specs/api-catalog/plan.md §2). Operations are declared in code next to
 * their routes and live only in memory; the database holds the catalog switch and admin overrides.
 */

export type DispatchRequest = {
  method: OperationHttpMethod;
  /** Concrete path with every `:param` filled. */
  path: string;
  query?: Record<string, string>;
  body?: unknown;
};

export type DispatchResponse = { statusCode: number; body: unknown };

export type OperationRunContext = {
  /** Runs one request through the real Express app as the signed-in user. */
  dispatch: (request: DispatchRequest) => Promise<DispatchResponse>;
};

/**
 * Title and example prompts (one per line) per culture, carried by the operation itself. Runtime
 * operations have them from the builder's chat description; package operations from the culture
 * files the package ships (`packageApiCatalogDescriptions.ts`). Built-in operations leave them out
 * and their `titleKey` / `examplesKey` resolve in the culture packs.
 */
export type OperationInlineTexts = Record<'us' | 'ir' | 'iq', { title: string; examples: string }>;

/** Server-side operation: the description contract plus, optionally, how to run it. */
export type OperationDefinition = OperationDescription & {
  texts?: OperationInlineTexts;
  /**
   * Extra words find_operations matches but nobody reads: a runtime Data API operation carries the
   * synonyms of its Edge model's semantic layer (Persian, English, Arabic).
   */
  searchTerms?: readonly string[];
  /**
   * Custom run (semantic or composite operations). Without it, the single route is called with
   * path params from the arguments, the rest as query (GET/DELETE) or body (other methods).
   */
  run?: (args: Record<string, unknown>, context: OperationRunContext) => Promise<DispatchResponse>;
};

export type OperationOverride = { disabled: boolean; risk: OperationRisk | null };

export type CatalogState = { enabled: boolean; attachedCatalogIds: ReadonlySet<string> };

export type RouteAccessChecker = (
  route: { method: OperationHttpMethod; path: string },
  principal: FunctionDocAccessPrincipal,
) => Promise<boolean>;

const PARAM_PATTERN = /:([A-Za-z_][A-Za-z0-9_]*)/g;

export const routeParamNames = (path: string): string[] => [...path.matchAll(PARAM_PATTERN)].map((match) => match[1]!);

const operationKey = (method: string, path: string): string => `${method.toUpperCase()} ${path}`;

export type RejectedRuntimeOperation = { id: string; reason: string };

export class OperationRegistry {
  private readonly operations = new Map<string, OperationDefinition>();

  /** Operations derived from APIs made at runtime (`runtimeOperations.ts`); replaced as a whole. */
  private runtimeOperations = new Map<string, OperationDefinition>();

  /** #321 phase 6 — operations shipped inside an installed package manifest. */
  private readonly packageOperations = new Map<string, Map<string, OperationDefinition>>();

  private findPackageOperation(id: string): OperationDefinition | undefined {
    for (const bucket of this.packageOperations.values()) {
      const found = bucket.get(id);
      if (found) return found;
    }
    return undefined;
  }

  register(definitions: readonly OperationDefinition[]): void {
    for (const definition of definitions) {
      if (this.operations.has(definition.id) || this.findPackageOperation(definition.id)) {
        throw new Error(`API catalog: duplicate operation id "${definition.id}".`);
      }
      if (definition.routes.length === 0) {
        throw new Error(`API catalog: operation "${definition.id}" has no route.`);
      }
      if (definition.routes.length > 1 && !definition.run) {
        throw new Error(`API catalog: composite operation "${definition.id}" needs a run().`);
      }
      for (const route of definition.routes) {
        const marked = findNonOperationRoute(route.method, route.path);
        if (marked) {
          throw new Error(`API catalog: operation "${definition.id}" uses ${route.method} ${route.path}, which is marked "${marked.reason}" (nonOperationRoutes.ts).`);
        }
      }
      this.operations.set(definition.id, definition);
    }
  }

  registerPackage(packageId: string, definitions: readonly OperationDefinition[]): void {
    const bucket = new Map<string, OperationDefinition>();
    for (const definition of definitions) {
      if (definition.catalogId !== packageId) {
        throw new Error(`API catalog: package "${packageId}" operation "${definition.id}" has catalogId "${definition.catalogId}".`);
      }
      if (this.operations.has(definition.id) || bucket.has(definition.id)) {
        throw new Error(`API catalog: duplicate package operation id "${definition.id}".`);
      }
      if (definition.routes.length === 0) {
        throw new Error(`API catalog: package operation "${definition.id}" has no route.`);
      }
      for (const route of definition.routes) {
        const marked = findNonOperationRoute(route.method, route.path);
        if (marked) {
          throw new Error(`API catalog: package operation "${definition.id}" uses ${route.method} ${route.path}, which is marked "${marked.reason}".`);
        }
      }
      bucket.set(definition.id, definition);
    }
    this.packageOperations.set(packageId, bucket);
  }

  unregisterPackage(packageId: string): void {
    this.packageOperations.delete(packageId);
  }

  /** Drops the operations of every package not listed; the rest stay available while they are read again. */
  retainPackages(packageIds: ReadonlySet<string>): void {
    for (const packageId of this.packageOperations.keys()) {
      if (!packageIds.has(packageId)) this.packageOperations.delete(packageId);
    }
  }

  /**
   * Replaces the runtime bucket. Unlike code and package operations, a bad runtime operation does
   * not throw: it is left out and returned, so one odd function never hides the others.
   */
  replaceRuntimeOperations(definitions: readonly OperationDefinition[]): RejectedRuntimeOperation[] {
    const rejected: RejectedRuntimeOperation[] = [];
    const describedShapes = new Set<string>();
    for (const operation of this.operations.values()) {
      for (const route of operation.routes) describedShapes.add(operationKey(route.method, normalizeRouteShape(route.path)));
    }
    for (const bucket of this.packageOperations.values()) {
      for (const operation of bucket.values()) {
        for (const route of operation.routes) describedShapes.add(operationKey(route.method, normalizeRouteShape(route.path)));
      }
    }
    const bucket = new Map<string, OperationDefinition>();
    for (const definition of definitions) {
      const reason = (() => {
        if (definition.catalogId !== RUNTIME_CATALOG_ID) return `catalogId must be "${RUNTIME_CATALOG_ID}"`;
        if (this.operations.has(definition.id) || this.findPackageOperation(definition.id) || bucket.has(definition.id)) return 'duplicate id';
        if (definition.routes.length !== 1 || definition.run) return 'a runtime operation calls exactly one route';
        const route = definition.routes[0]!;
        if (isForbiddenOperationPath(route.path)) return 'forbidden surface';
        const marked = findNonOperationRoute(route.method, route.path);
        if (marked) return `route marked "${marked.reason}"`;
        if (describedShapes.has(operationKey(route.method, normalizeRouteShape(route.path)))) return 'route already described';
        return null;
      })();
      if (reason) rejected.push({ id: definition.id, reason });
      else bucket.set(definition.id, definition);
    }
    this.runtimeOperations = bucket;
    return rejected;
  }

  clearRuntimeOperations(): void {
    this.runtimeOperations = new Map();
  }

  get(id: string): OperationDefinition | undefined {
    return this.operations.get(id) ?? this.findPackageOperation(id) ?? this.runtimeOperations.get(id);
  }

  list(): OperationDefinition[] {
    const merged = [...this.operations.values()];
    for (const bucket of this.packageOperations.values()) {
      merged.push(...bucket.values());
    }
    merged.push(...this.runtimeOperations.values());
    return merged.sort((left, right) => left.id.localeCompare(right.id));
  }

  /** Every `METHOD path` that has a description (coverage report and guard). */
  describedRouteKeys(): Set<string> {
    const keys = new Set<string>();
    for (const operation of this.list()) {
      for (const route of operation.routes) keys.add(operationKey(route.method, route.path));
    }
    return keys;
  }

  clearForTests(): void {
    this.operations.clear();
    this.packageOperations.clear();
    this.runtimeOperations = new Map();
  }
}

export const operationRegistry = new OperationRegistry();

/** Adds operations declared next to their routes. Called once per area at boot. */
export const describeOperations = (definitions: readonly OperationDefinition[]): void => {
  operationRegistry.register(definitions);
};

export const effectiveRisk = (operation: OperationDescription, override?: OperationOverride | null): OperationRisk => (
  maxRisk(operation.risk, override?.risk ?? null)
);

export type VisibilityInput = {
  operation: OperationDefinition;
  principal: FunctionDocAccessPrincipal;
  catalogState: CatalogState;
  override?: OperationOverride | null;
  canAccessRoute: RouteAccessChecker;
};

export type VisibilityResult =
  | { visible: true }
  | { visible: false; reason: 'layer_disabled' | 'catalog_detached' | 'operation_disabled' | 'forbidden_surface' | 'no_access' };

/** R2 — attached, not disabled, not forbidden, and every route allowed for this user. */
export const checkOperationVisibility = async (input: VisibilityInput): Promise<VisibilityResult> => {
  const { operation, principal, catalogState, override, canAccessRoute } = input;
  if (!catalogState.enabled) return { visible: false, reason: 'layer_disabled' };
  if (!catalogState.attachedCatalogIds.has(operation.catalogId)) return { visible: false, reason: 'catalog_detached' };
  if (override?.disabled) return { visible: false, reason: 'operation_disabled' };
  if (operation.routes.some((route) => isForbiddenOperationPath(route.path))) {
    return { visible: false, reason: 'forbidden_surface' };
  }
  for (const route of operation.routes) {
    if (!(await canAccessRoute(route, principal))) return { visible: false, reason: 'no_access' };
  }
  return { visible: true };
};

/** Fills `:param` segments; throws when an argument is missing. Returns the args left over. */
export const fillRoutePath = (
  path: string,
  args: Record<string, unknown>,
): { path: string; rest: Record<string, unknown> } => {
  const rest = { ...args };
  const filled = path.replace(PARAM_PATTERN, (_match, name: string) => {
    const value = rest[name];
    if (value === undefined || value === null || value === '') {
      throw new Error(`Missing path argument "${name}".`);
    }
    delete rest[name];
    return encodeURIComponent(String(value));
  });
  return { path: filled, rest };
};

const toQuery = (args: Record<string, unknown>): Record<string, string> => {
  const query: Record<string, string> = {};
  for (const [key, value] of Object.entries(args)) {
    if (value === undefined || value === null) continue;
    query[key] = Array.isArray(value) ? value.map(String).join(',') : String(value);
  }
  return query;
};

/** Default run for single-route operations. */
export const buildDefaultDispatchRequest = (
  operation: OperationDefinition,
  args: Record<string, unknown>,
): DispatchRequest => {
  const route = operation.routes[0]!;
  const { path, rest } = fillRoutePath(route.path, args);
  if (route.method === 'GET' || route.method === 'DELETE') {
    return { method: route.method, path, query: toQuery(rest) };
  }
  return { method: route.method, path, body: rest };
};

export const runOperation = (
  operation: OperationDefinition,
  args: Record<string, unknown>,
  context: OperationRunContext,
): Promise<DispatchResponse> => (
  operation.run ? operation.run(args, context) : context.dispatch(buildDefaultDispatchRequest(operation, args))
);
