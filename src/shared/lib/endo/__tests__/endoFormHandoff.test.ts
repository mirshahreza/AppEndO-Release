// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import type { CrudSetSpec } from '../../../../domain/component-designer/crudSetSpec';
import {
  ENDO_FORM_QUERY_PARAM,
  endoFormHandoffUrl,
  matchCrudSetHandoff,
  putEndoFormHandoff,
  takeEndoFormHandoff,
  type EndoFormHandoff,
} from '../endoFormHandoff';

/** #31 (decision 18) — the one-time hand-off behind "Open the form". */

const handoff: EndoFormHandoff = {
  pageKey: 'customers',
  endpoint: { method: 'POST', path: '/api/customers' },
  values: { name: 'Sara', email: 'sara@example.com' },
};

const spec = {
  name: 'Customers',
  listApi: { endpointId: '/api/customers' },
  columns: [],
  createApis: [{ id: 'c1', label: 'Add customer', endpointId: 'POST /api/customers', acceptedFields: ['name'] }],
  patches: [{ id: 'p1', label: 'Edit customer', endpointId: 'PUT /api/customers/{id}', kind: 'content', acceptedFields: ['name'] }],
} as unknown as CrudSetSpec;

afterEach(() => window.sessionStorage.clear());

describe('endo form hand-off', () => {
  it('is taken once, and only the id goes in the URL', () => {
    const id = putEndoFormHandoff(handoff);
    const url = endoFormHandoffUrl('/shop/customers', id);
    expect(url).toBe(`/shop/customers?${ENDO_FORM_QUERY_PARAM}=${id}`);
    expect(url).not.toContain('Sara');
    expect(url).not.toContain('sara%40example.com');
    expect(takeEndoFormHandoff(id)).toEqual(handoff);
    expect(takeEndoFormHandoff(id)).toBeNull();
  });

  it('keeps other query parameters and drops old or unknown hand-offs', () => {
    expect(endoFormHandoffUrl('/shop/customers?tab=all', 'abc12345')).toBe(`/shop/customers?tab=all&${ENDO_FORM_QUERY_PARAM}=abc12345`);
    const id = putEndoFormHandoff(handoff, 0);
    expect(takeEndoFormHandoff(id, 11 * 60_000)).toBeNull();
    expect(takeEndoFormHandoff('missing-id-123')).toBeNull();
    expect(takeEndoFormHandoff('../x')).toBeNull();
  });

  it('matches a CRUD Set create form by method and route shape', () => {
    expect(matchCrudSetHandoff(spec, handoff)).toEqual({ kind: 'create', createId: 'c1', values: handoff.values });
    expect(matchCrudSetHandoff(spec, { ...handoff, endpoint: { method: 'POST', path: '/api/orders' } })).toBeNull();
  });

  it('matches a patch form and takes the record id from the path parameter', () => {
    const update: EndoFormHandoff = { pageKey: 'customers', endpoint: { method: 'PUT', path: '/api/customers/:customerId' }, values: { customerId: 7, name: 'Sara' } };
    expect(matchCrudSetHandoff(spec, update)).toEqual({ kind: 'patch', patchId: 'p1', recordId: '7', values: update.values });
    expect(matchCrudSetHandoff(spec, { ...update, values: { name: 'Sara' } })).toBeNull();
  });
});
