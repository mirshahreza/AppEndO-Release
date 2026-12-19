// @vitest-environment jsdom

import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { HttpRequestActionForm } from '../HttpRequestActionForm';
import type { CanonicalMapping, WorkflowSecretReference } from '../../types';

afterEach(cleanup);

const ctx = { consumerNodeKey: 'a1', isWaitEventContext: false, isWorkItemOutputContext: false, isOutputAssignmentContext: false, isForEachItemContext: false };

const secretReferences: WorkflowSecretReference[] = [
  { id: 1, name: 'CRM_API_TOKEN', label: 'CRM token', description: null, configuredOnThisNode: true, hasStoredValue: false, createdAt: null, updatedAt: null },
];

const configWithHeader: CanonicalMapping = {
  type: 'OBJECT',
  fields: { headers: { type: 'EXPRESSION', expression: { op: 'LITERAL', value: { Authorization: '' } } } },
};

const Harness: React.FC<{ refs: WorkflowSecretReference[] }> = ({ refs }) => {
  const [config, setConfig] = React.useState<CanonicalMapping>(configWithHeader);
  return (
    <HttpRequestActionForm
      definitionId={1}
      input={{ type: 'OBJECT', fields: {} }}
      config={config}
      onChangeInput={() => undefined}
      onChangeConfig={setConfig}
      context={ctx}
      secretReferences={refs}
    />
  );
};

describe('HttpRequestActionForm — header secret references', () => {
  it('shows the secret hint and fills a header value from the picked reference', () => {
    render(<Harness refs={secretReferences} />);

    expect(screen.getByText(/each value is the NAME of a stored secret/)).toBeInTheDocument();
    const selectRoot = screen.getByText('Pick a secret…').closest('[data-slot="select"]') as HTMLElement;
    const picker = selectRoot.querySelector('select') as HTMLSelectElement;
    fireEvent.change(picker, { target: { value: 'CRM_API_TOKEN' } });

    expect((screen.getByPlaceholderText('secret reference name, e.g. CRM_API_TOKEN') as HTMLInputElement).value).toBe('CRM_API_TOKEN');
  });

  it('keeps the hint but omits the picker when no references are registered', () => {
    render(<Harness refs={[]} />);

    expect(screen.getByText(/each value is the NAME of a stored secret/)).toBeInTheDocument();
    expect(screen.queryByText('Pick a secret…')).not.toBeInTheDocument();
  });
});
