import { describe, expect, it } from 'vitest';
import { normalizeAgentStreamEvent } from '../agentValidators';

/** #31 (decision 18) — the form_offer stream event. */

const valid = {
  type: 'form_offer',
  operationId: 'data.customers.create',
  titleKey: 'apiCatalog.ops.data.customers.create.title',
  source: { kind: 'form', portal: 'shop', pageKey: 'customers', path: '/shop/customers', formLabel: 'Add customer' },
  endpoint: { method: 'post', path: '/api/customers' },
  values: { name: 'Sara' },
};

describe('form_offer event', () => {
  it('keeps a form offer and normalizes the endpoint method', () => {
    expect(normalizeAgentStreamEvent(valid)).toEqual({ ...valid, endpoint: { method: 'POST', path: '/api/customers' } });
  });

  it('defaults missing values to an empty object', () => {
    expect(normalizeAgentStreamEvent({ ...valid, values: 'x' })).toMatchObject({ values: {} });
  });

  it('refuses a page source, a missing endpoint and a path that leaves the app', () => {
    expect(() => normalizeAgentStreamEvent({ ...valid, source: { ...valid.source, kind: 'page' } })).toThrow(/form_offer/);
    expect(() => normalizeAgentStreamEvent({ ...valid, endpoint: undefined })).toThrow(/form_offer/);
    expect(() => normalizeAgentStreamEvent({ ...valid, source: { ...valid.source, path: 'https://example.com/x' } })).toThrow(/form_offer/);
    expect(() => normalizeAgentStreamEvent({ ...valid, source: { ...valid.source, path: '//example.com/x' } })).toThrow(/form_offer/);
    expect(() => normalizeAgentStreamEvent({ ...valid, operationId: '' })).toThrow(/form_offer/);
  });
});
