// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { CrudSetSpec } from '../../../../domain/component-designer/crudSetSpec';
import { EndoFormHandoffProvider, useEndoFormHandoffOpenRequest } from '../EndoFormHandoffContext';

/** #31 (decision 18) — the first CRUD Set on the page whose form calls the endpoint claims the hand-off. */

const spec = (id: string, endpointId: string) => ({
  name: id,
  listApi: { endpointId: '/api/x' },
  columns: [],
  createApis: [{ id, label: id, endpointId, acceptedFields: ['name'] }],
  patches: [],
}) as unknown as CrudSetSpec;

const Probe: React.FC<{ spec: CrudSetSpec; testId: string }> = ({ spec: value, testId }) => {
  const request = useEndoFormHandoffOpenRequest(value);
  return <span data-testid={testId}>{request ? JSON.stringify(request) : 'none'}</span>;
};

afterEach(cleanup);

describe('EndoFormHandoffProvider', () => {
  it('gives the hand-off to the one matching CRUD Set, once', () => {
    const first = spec('a', 'POST /api/customers');
    const other = spec('b', 'POST /api/orders');
    const same = spec('c', 'POST /api/customers');
    render(
      <EndoFormHandoffProvider handoff={{ pageKey: 'p', endpoint: { method: 'POST', path: '/api/customers' }, values: { name: 'Sara' } }}>
        <Probe spec={other} testId="other" />
        <Probe spec={first} testId="first" />
        <Probe spec={same} testId="same" />
      </EndoFormHandoffProvider>,
    );
    expect(screen.getByTestId('other').textContent).toBe('none');
    expect(JSON.parse(screen.getByTestId('first').textContent!)).toEqual({ kind: 'create', createId: 'a', values: { name: 'Sara' } });
    expect(screen.getByTestId('same').textContent).toBe('none');
  });

  it('opens nothing without a hand-off', () => {
    render(
      <EndoFormHandoffProvider handoff={null}>
        <Probe spec={spec('a', 'POST /api/customers')} testId="first" />
      </EndoFormHandoffProvider>,
    );
    expect(screen.getByTestId('first').textContent).toBe('none');
  });
});
