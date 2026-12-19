import type { OperationSource } from '../../../shared/api/contracts/api-catalog/types';
import {
  normalizePortalPagePath,
  type ExperienceManifest,
} from '../../../shared/api/contracts/platform/experienceManifest';
import type { DesignerDocument } from '../../../domain/component-designer/types';
import { DESIGNER_PALETTE_ITEM_ID_PROP } from '../../../domain/component-designer/propRegistry';
import {
  CRUD_SET_PALETTE_ITEM_ID,
  parseCrudSetSpec,
  type CrudSetSpec,
} from '../../../domain/component-designer/crudSetSpec';
import type { OperationDefinition } from './operationRegistry';
import { parseCrudSetEndpoint, routeShapeKey as routeKey } from '../../../shared/api/contracts/api-catalog/routeShape';

/**
 * #31 Phase 2 (decision 18) — every operation records the page or form it comes from. Published
 * pages are read from the experience manifest; each CRUD Set on a page binds its list, read-one,
 * create, patch and delete routes. A create or patch form makes the source a `form`.
 */

const SOURCE_TTL_MS = 30_000;

type CrudSetBinding = { method: string; path: string; formLabel?: string };

/** Forms first, so a route a form posts to is a `form` even when the list also calls it. */
const crudSetBindings = (spec: CrudSetSpec): CrudSetBinding[] => {
  const bindings: CrudSetBinding[] = [];
  const add = (endpointId: string | undefined, method: string, formLabel?: string) => {
    const parsed = parseCrudSetEndpoint(endpointId, method);
    if (parsed) bindings.push({ ...parsed, ...(formLabel ? { formLabel } : {}) });
  };
  for (const create of spec.createApis) add(create.endpointId, 'POST', create.label.trim() || undefined);
  for (const patch of spec.patches) add(patch.endpointId, 'PATCH', patch.label.trim() || undefined);
  add(spec.listApi.endpointId, 'GET');
  add(spec.readOneApi?.endpointId, 'GET');
  add(spec.deleteApi?.endpointId, 'DELETE');
  return bindings;
};

const crudSetSpecsOf = (document: DesignerDocument): CrudSetSpec[] => {
  const nodes = Object.values(document.nodes ?? {}).sort((left, right) => (
    left.order - right.order || left.id.localeCompare(right.id)
  ));
  const specs: CrudSetSpec[] = [];
  for (const node of nodes) {
    if (node.props?.[DESIGNER_PALETTE_ITEM_ID_PROP] !== CRUD_SET_PALETTE_ITEM_ID) continue;
    const spec = parseCrudSetSpec(node.props.spec);
    if (spec) specs.push(spec);
  }
  return specs;
};

export type OperationSourceIndex = {
  /** The source of the first route of `operation` a published page binds; the operation's own `source` wins. */
  sourceOf: (operation: Pick<OperationDefinition, 'routes' | 'source'>) => OperationSource | undefined;
};

/** Builds the `METHOD shape` → source map. Pages are visited in a fixed order; the first page wins. */
export const buildOperationSourceIndex = (
  manifest: ExperienceManifest | null,
  loadDocument: (loaderRef: string) => DesignerDocument | null,
): OperationSourceIndex => {
  const sources = new Map<string, OperationSource>();
  const pages = (manifest?.portals ?? [])
    .filter((portal) => portal.enabled !== false)
    .flatMap((portal) => portal.pages
      .filter((page) => typeof page.loaderRef === 'string' && page.loaderRef.trim().length > 0)
      .map((page) => ({ portal, page, path: `/${normalizePortalPagePath(portal.segment, page.path).replace(/^\/+/, '')}` })))
    .sort((left, right) => left.path.localeCompare(right.path) || left.page.pageKey.localeCompare(right.page.pageKey));

  for (const { portal, page, path } of pages) {
    let document: DesignerDocument | null = null;
    try {
      document = loadDocument(page.loaderRef!.trim());
    } catch {
      document = null;
    }
    if (!document) continue;
    for (const spec of crudSetSpecsOf(document)) {
      for (const binding of crudSetBindings(spec)) {
        const key = routeKey(binding.method, binding.path);
        if (sources.has(key)) continue;
        sources.set(key, {
          kind: binding.formLabel ? 'form' : 'page',
          portal: portal.segment,
          pageKey: page.pageKey,
          path,
          ...(binding.formLabel ? { formLabel: binding.formLabel } : {}),
        });
      }
    }
  }

  return {
    sourceOf: (operation) => {
      if (operation.source) return operation.source;
      for (const route of operation.routes) {
        const found = sources.get(routeKey(route.method, route.path));
        if (found) return found;
      }
      return undefined;
    },
  };
};

export type OperationSourceDeps = {
  loadManifest: () => Promise<ExperienceManifest | null>;
  loadDocument: (loaderRef: string) => DesignerDocument | null;
  now?: () => number;
};

/**
 * Cached index. Pages and designer documents have no single publish hook, so the index lives for
 * a short time (30 s, like route access) and is rebuilt lazily on the next read.
 */
export const createOperationSourceLoader = (deps: OperationSourceDeps) => {
  const now = deps.now ?? Date.now;
  let cached: Promise<OperationSourceIndex> | null = null;
  let loadedAt = 0;
  return (): Promise<OperationSourceIndex> => {
    if (!cached || now() - loadedAt > SOURCE_TTL_MS) {
      loadedAt = now();
      cached = deps.loadManifest()
        .then((manifest) => buildOperationSourceIndex(manifest, deps.loadDocument));
      cached.catch(() => { cached = null; });
    }
    return cached;
  };
};

let defaultLoader: (() => Promise<OperationSourceIndex>) | null = null;

const EMPTY_INDEX: OperationSourceIndex = { sourceOf: (operation) => operation.source };

/** The live index over the default experience manifest and published designer pages. */
export const loadOperationSourceIndex = async (): Promise<OperationSourceIndex> => {
  if (!defaultLoader) {
    const [{ getDefaultExperienceManifestService }, { loadPublishedDesignerPageLayout }] = await Promise.all([
      import('../platform/experienceManifest.service'),
      import('../platform/publishedDesignerPage.service'),
    ]);
    defaultLoader = createOperationSourceLoader({
      loadManifest: async () => (await getDefaultExperienceManifestService().getManifest()).manifest,
      loadDocument: (loaderRef) => loadPublishedDesignerPageLayout(loaderRef).document,
    });
  }
  try {
    return await defaultLoader();
  } catch (error) {
    console.warn('[api-catalog] operation sources failed to load:', error instanceof Error ? error.message : error);
    return EMPTY_INDEX;
  }
};
