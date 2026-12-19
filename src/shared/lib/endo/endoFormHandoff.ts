import { parseCrudSetEndpoint, routeShapeKey } from '../../api/contracts/api-catalog/routeShape';
import type { CrudSetSpec } from '../../../domain/component-designer/crudSetSpec';

/**
 * #31 (decision 18) — "Open the form" from a chat form offer. The values the user already said
 * may be personal data, so they never go in the URL: they wait here under a random id, and the
 * page URL carries only `?endoForm=<id>`. The page takes the hand-off once (it is gone after that).
 * sessionStorage keeps it through a full page load in the same tab; memory is the fallback.
 */

export const ENDO_FORM_QUERY_PARAM = 'endoForm';

const STORAGE_PREFIX = 'appendo.endoForm.';
const MAX_AGE_MS = 10 * 60_000;

export type EndoFormHandoff = {
  pageKey: string;
  endpoint: { method: string; path: string };
  values: Record<string, unknown>;
};

type StoredHandoff = EndoFormHandoff & { createdAt: number };

const memoryStore = new Map<string, string>();

const storage = (): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> => {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) return window.sessionStorage;
  } catch {
    // Storage blocked: memory only.
  }
  return {
    getItem: (key) => memoryStore.get(key) ?? null,
    setItem: (key, value) => { memoryStore.set(key, value); },
    removeItem: (key) => { memoryStore.delete(key); },
  };
};

const randomId = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID().replaceAll('-', '');
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
};

/** Stores the hand-off and returns its id (the only thing that goes in the URL). */
export const putEndoFormHandoff = (handoff: EndoFormHandoff, now: number = Date.now()): string => {
  const id = randomId();
  const stored: StoredHandoff = { ...handoff, createdAt: now };
  storage().setItem(`${STORAGE_PREFIX}${id}`, JSON.stringify(stored));
  return id;
};

/** Returns the hand-off once and removes it; an unknown, old or broken one is `null`. */
export const takeEndoFormHandoff = (id: string, now: number = Date.now()): EndoFormHandoff | null => {
  if (!/^[a-z0-9]{8,64}$/i.test(id)) return null;
  const store = storage();
  const key = `${STORAGE_PREFIX}${id}`;
  const raw = store.getItem(key);
  store.removeItem(key);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredHandoff>;
    if (typeof parsed.createdAt !== 'number' || now - parsed.createdAt > MAX_AGE_MS) return null;
    if (typeof parsed.pageKey !== 'string' || !parsed.endpoint || typeof parsed.endpoint.method !== 'string'
      || typeof parsed.endpoint.path !== 'string') return null;
    const values = parsed.values && typeof parsed.values === 'object' && !Array.isArray(parsed.values) ? parsed.values : {};
    return { pageKey: parsed.pageKey, endpoint: { method: parsed.endpoint.method, path: parsed.endpoint.path }, values };
  } catch {
    return null;
  }
};

/** The in-app URL that opens the page with the hand-off: `path?endoForm=<id>`. */
export const endoFormHandoffUrl = (path: string, id: string): string => {
  const [base, query = ''] = path.split('?');
  const params = new URLSearchParams(query);
  params.set(ENDO_FORM_QUERY_PARAM, id);
  return `${base}?${params.toString()}`;
};

/** What a CRUD Set opens for a hand-off: its create form, or a patch form for one record. */
export type CrudSetOpenRequest =
  | { kind: 'create'; createId: string; values: Record<string, unknown> }
  | { kind: 'patch'; patchId: string; recordId: string; values: Record<string, unknown> };

/** Names of the path parameters of a route (`/api/x/:id` and `/api/x/{id}` give `id`). */
const pathParamNames = (path: string): string[] => path
  .split('/')
  .map((segment) => segment.match(/^:(\w+)/)?.[1] ?? segment.match(/^\{(\w+)\}$/)?.[1] ?? '')
  .filter(Boolean);

/**
 * The form of `spec` whose route is the hand-off's endpoint: a create form, else a patch form
 * (the record id is the value of the endpoint's last path parameter). `null` when none matches.
 */
export const matchCrudSetHandoff = (spec: CrudSetSpec, handoff: EndoFormHandoff): CrudSetOpenRequest | null => {
  const target = routeShapeKey(handoff.endpoint.method, handoff.endpoint.path);
  const matches = (endpointId: string | undefined, defaultMethod: string) => {
    const parsed = parseCrudSetEndpoint(endpointId, defaultMethod);
    return parsed ? routeShapeKey(parsed.method, parsed.path) === target : false;
  };
  const create = spec.createApis.find((item) => matches(item.endpointId, 'POST'));
  if (create) return { kind: 'create', createId: create.id, values: { ...handoff.values } };
  const patch = spec.patches.find((item) => matches(item.endpointId, 'PATCH'));
  if (!patch) return null;
  const idParam = pathParamNames(handoff.endpoint.path).at(-1);
  const recordId = idParam ? handoff.values[idParam] : undefined;
  if (typeof recordId !== 'string' && typeof recordId !== 'number') return null;
  if (String(recordId).trim() === '') return null;
  return { kind: 'patch', patchId: patch.id, recordId: String(recordId), values: { ...handoff.values } };
};
