// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CreateCrudSetWizardSteps, type CreateCrudSetWizardHandle } from '../CreateCrudSetWizardSteps';

vi.mock('../../BindingApiEndpointPicker', () => ({ BindingApiEndpointPicker: () => null }));

afterEach(cleanup);

const FILTER_STEP = 3;
const CREATE_STEP = 4;
const DELETE_STEP = 6;

const renderStep = (visibleStep: number) => {
  const ref = React.createRef<CreateCrudSetWizardHandle>();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CreateCrudSetWizardSteps ref={ref} open visibleStep={visibleStep} />
    </QueryClientProvider>,
  );
  const next = () => {
    let passed = false;
    act(() => { passed = ref.current!.validateStep(visibleStep); });
    return passed;
  };
  return { next };
};

describe('CreateCrudSetWizardSteps', () => {
  it('stops on a delete switch without a delete API', () => {
    const { next } = renderStep(DELETE_STEP);
    expect(next()).toBe(true);
    fireEvent.click(screen.getByRole('checkbox', { name: /includeDelete|delete records/i }));
    expect(next()).toBe(false);
    expect(screen.getByText(/error\.delete|Pick a delete API/)).toBeInTheDocument();
  });

  it('stops on a create switch with no complete create action', () => {
    const { next } = renderStep(CREATE_STEP);
    expect(next()).toBe(true);
    fireEvent.click(screen.getByRole('checkbox', { name: /includeCreate|add records/i }));
    expect(next()).toBe(false);
  });

  it('stops on a filter without a field or options', () => {
    const { next } = renderStep(FILTER_STEP);
    expect(next()).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /addFilter|add filter/i }));
    expect(next()).toBe(false);
  });
});
