/**
 * @vitest-environment jsdom
 */
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { ToolbarCreateControl } from '../ToolbarCreateControl';
import { ViewportTierContext } from '../../lib/ViewportTierProvider';

afterEach(() => {
  cleanup();
});

describe('ToolbarCreateControl', () => {
  it('renders Plus + label from lg for a single create target', () => {
    render(
      <ViewportTierContext.Provider value="desktop">
        <ToolbarCreateControl items={[{ id: 'one', label: 'Add role', onClick: vi.fn() }]} />
      </ViewportTierContext.Provider>,
    );

    const button = screen.getByRole('button', { name: 'Add role' });
    expect(button.textContent?.trim()).toBe('Add role');
  });

  it('renders icon-only plus below lg', () => {
    render(
      <ViewportTierContext.Provider value="tablet">
        <ToolbarCreateControl items={[{ id: 'one', label: 'Add role', onClick: vi.fn() }]} />
      </ViewportTierContext.Provider>,
    );

    const button = screen.getByRole('button', { name: 'Add role' });
    expect(button.textContent?.trim()).toBe('');
  });

  it('labels the multi-target menu "New" from lg', () => {
    render(
      <ViewportTierContext.Provider value="wide">
        <ToolbarCreateControl
          items={[
            { id: 'a', label: 'Add A', onClick: vi.fn() },
            { id: 'b', label: 'Add B', onClick: vi.fn() },
          ]}
        />
      </ViewportTierContext.Provider>,
    );

    expect(screen.getByTestId('toolbar-create')).toHaveTextContent('New');
  });

  it('opens a dropdown with labeled items for multiple create targets', async () => {
    const onIndividual = vi.fn();
    const onCompany = vi.fn();

    render(
      <ToolbarCreateControl
        items={[
          { id: 'individual', label: 'Add Individual', onClick: onIndividual },
          { id: 'company', label: 'Add Company', onClick: onCompany },
        ]}
        triggerAriaLabel="Create user"
      />,
    );

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Create user' }));
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: 'Add Company' }));
    });

    expect(onCompany).toHaveBeenCalledTimes(1);
    expect(onIndividual).not.toHaveBeenCalled();
  });
});
