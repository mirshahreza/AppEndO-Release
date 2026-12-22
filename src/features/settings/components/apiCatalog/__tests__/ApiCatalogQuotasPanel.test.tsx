// @vitest-environment jsdom

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { CultureProvider } from '../../../../../core/culture/CultureContext';
import { ApiCatalogQuotasPanel, splitQuotaWindow, validateQuotaForm } from '../ApiCatalogQuotasPanel';
import type { ApiCatalogQuotaDto } from '../../../../../shared/api/contracts/api-catalog/types';

const { saveMutate, deleteMutate, state } = vi.hoisted(() => ({
  saveMutate: vi.fn(),
  deleteMutate: vi.fn(),
  state: { items: [] as unknown[] },
}));

vi.mock('../../../../../shared/api/queries/apiCatalog', () => ({
  useApiCatalogQuotasQuery: () => ({ data: state.items, isError: false }),
  useSaveApiCatalogQuotaMutation: () => ({ mutate: saveMutate, isPending: false }),
  useDeleteApiCatalogQuotaMutation: () => ({ mutate: deleteMutate, isPending: false }),
}));

const EDITOR_QUOTA: ApiCatalogQuotaDto = {
  id: 'q1', scopeKind: 'role', scopeValue: 'EDITOR', target: 'operation', pattern: 'core.users.*',
  maxCalls: 50, windowSeconds: 3600, enabled: true, updatedAt: null,
};

/** UiSelect is a HeroUI select; its hidden native select takes the change. */
const pickOption = (label: string, value: string) => {
  const select = screen.getByLabelText(label).closest('[data-slot="select"]')?.querySelector('select');
  if (!select) throw new Error(`No select for ${label}`);
  fireEvent.change(select, { target: { value } });
};

const renderPanel = (cultureId = 'us') => render(
  <CultureProvider cultureId={cultureId} translationBundleSource="embedded">
    <ApiCatalogQuotasPanel />
  </CultureProvider>,
);

describe('Settings → API catalog → Call quotas', () => {
  beforeEach(() => {
    saveMutate.mockReset();
    deleteMutate.mockReset();
    state.items = [EDITOR_QUOTA];
  });
  afterEach(() => cleanup());

  it('lists a rule with who, the limit in human units, the pattern and the target', () => {
    renderPanel();
    const row = screen.getByTestId('api-catalog-quota-q1');
    expect(within(row).getByText('Role EDITOR · 50 calls per 1 h')).toBeTruthy();
    expect(within(row).getByText('core.users.*')).toBeTruthy();
    expect(within(row).getByText('Operations')).toBeTruthy();
    expect(screen.queryByText(/settings\.forms\.apiCatalog\./)).toBeNull();
  });

  it('shows the empty state', () => {
    state.items = [];
    renderPanel();
    expect(screen.getByText('No quotas yet. Calls are not limited.')).toBeTruthy();
  });

  it('adds a rule through the dialog and sends the window in seconds', () => {
    state.items = [];
    renderPanel();
    fireEvent.click(screen.getByTestId('api-catalog-quota-add'));
    pickOption('Applies to', 'user');
    fireEvent.change(screen.getByLabelText('User id'), { target: { value: '42' } });
    pickOption('Counts', 'proxy');
    fireEvent.change(screen.getByLabelText('Max calls'), { target: { value: '10' } });
    fireEvent.change(screen.getByLabelText('Window length'), { target: { value: '15' } });
    pickOption('Window unit', 'minutes');
    fireEvent.click(screen.getByTestId('api-catalog-quota-save'));
    expect(saveMutate).toHaveBeenCalledTimes(1);
    expect(saveMutate.mock.calls[0][0]).toEqual({
      id: null,
      quota: { scopeKind: 'user', scopeValue: '42', target: 'proxy', pattern: '*', maxCalls: 10, windowSeconds: 900, enabled: true },
    });
  });

  it('refuses a bad pattern without calling the API', () => {
    renderPanel();
    fireEvent.click(screen.getByLabelText(/^Edit quota: /));
    fireEvent.change(screen.getByLabelText('Pattern'), { target: { value: 'core.*.users' } });
    fireEvent.click(screen.getByTestId('api-catalog-quota-save'));
    expect(saveMutate).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain('Pattern must be *');
  });

  it('edits an existing rule by id', () => {
    renderPanel();
    fireEvent.click(screen.getByLabelText(/^Edit quota: /));
    fireEvent.change(screen.getByLabelText('Max calls'), { target: { value: '75' } });
    fireEvent.click(screen.getByTestId('api-catalog-quota-save'));
    expect(saveMutate.mock.calls[0][0]).toEqual({
      id: 'q1',
      quota: { scopeKind: 'role', scopeValue: 'EDITOR', target: 'operation', pattern: 'core.users.*', maxCalls: 75, windowSeconds: 3600, enabled: true },
    });
  });

  it('asks before deleting and deletes on confirm', () => {
    renderPanel();
    fireEvent.click(screen.getByLabelText(/^Delete call quota: /));
    expect(screen.getByText('Delete this quota rule?')).toBeTruthy();
    expect(deleteMutate).not.toHaveBeenCalled();
    const dialogButtons = screen.getAllByRole('button', { name: /Delete/ });
    fireEvent.click(dialogButtons[dialogButtons.length - 1]);
    expect(deleteMutate).toHaveBeenCalledWith('q1', expect.anything());
  });

  it('renders Persian copy', async () => {
    renderPanel('ir');
    await waitFor(
      () => {
        expect(screen.getByText('افزودن سهمیه')).toBeTruthy();
      },
      { timeout: 15_000 },
    );
    expect(screen.getByText('نقش EDITOR · 50 فراخوانی در هر 1 ساعت')).toBeTruthy();
  });

  it('splits windows into the largest even unit and validates the 31-day cap', () => {
    expect(splitQuotaWindow(3600)).toEqual({ amount: 1, unit: 'hours' });
    expect(splitQuotaWindow(90)).toEqual({ amount: 90, unit: 'seconds' });
    expect(splitQuotaWindow(2 * 86_400)).toEqual({ amount: 2, unit: 'days' });
    const base = { scopeKind: 'everyone', scopeValue: '', target: 'operation', pattern: '*', maxCalls: '1', windowUnit: 'days', enabled: true } as const;
    expect(validateQuotaForm({ ...base, windowAmount: '31' })).toHaveProperty('input');
    expect(validateQuotaForm({ ...base, windowAmount: '32' })).toEqual({ error: 'errors.window' });
    expect(validateQuotaForm({ ...base, scopeKind: 'role', scopeValue: 'bad role', windowAmount: '1' })).toEqual({ error: 'errors.role' });
  });
});
