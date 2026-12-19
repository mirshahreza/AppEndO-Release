/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import type { UserMemory } from '../../../../shared/api/contracts/ai/userMemory';

/** #31 decision 22 — My assistant memory: list, add, delete one, delete all. */

const { addAsync, deleteAsync, clearAsync, MockMemoryError } = vi.hoisted(() => {
  class MockMemoryError extends Error {
    constructor(message: string, readonly code: string | null) {
      super(message);
    }
  }
  return {
    addAsync: vi.fn(async (_text: string) => ({})),
    deleteAsync: vi.fn(async (_id: number) => undefined),
    clearAsync: vi.fn(async () => 2),
    MockMemoryError,
  };
});

const items: UserMemory[] = [
  { id: 3, text: 'Answer me in Persian', source: 'assistant', createdAt: '2026-12-18T10:00:00.000Z', updatedAt: '2026-12-18T10:00:00.000Z' },
  { id: 2, text: 'My team is Finance', source: 'user', createdAt: '2026-12-17T10:00:00.000Z', updatedAt: '2026-12-17T10:00:00.000Z' },
];

vi.mock('../../../../core/culture/CultureContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../core/culture/CultureContext')>()),
  useCultureT: () => (key: string) => key,
}));

vi.mock('../../../../shared/api/queries/myAssistantMemory', () => ({
  MyAssistantMemoryError: MockMemoryError,
  useMyAssistantMemoryQuery: () => ({ data: { items, limit: 200 }, isLoading: false, isError: false }),
  useAddMyAssistantMemoryMutation: () => ({ mutateAsync: addAsync, isPending: false }),
  useDeleteMyAssistantMemoryMutation: () => ({ mutateAsync: deleteAsync, isPending: false }),
  useClearMyAssistantMemoryMutation: () => ({ mutateAsync: clearAsync, isPending: false }),
}));

import { MyAssistantMemoryDialog } from '../MyAssistantMemoryDialog';

afterEach(() => {
  cleanup();
  addAsync.mockClear();
  deleteAsync.mockClear();
  clearAsync.mockClear();
});

describe('MyAssistantMemoryDialog', () => {
  it('lists the memories with where each came from', () => {
    render(<MyAssistantMemoryDialog open onClose={vi.fn()} />);
    const rows = screen.getAllByTestId('my-memory-row');
    expect(rows).toHaveLength(2);
    expect(within(rows[0]!).getByText('Answer me in Persian')).toBeInTheDocument();
    expect(rows[0]!.textContent).toContain('endo.myMemory.sourceAssistant');
    expect(rows[1]!.textContent).toContain('endo.myMemory.sourceUser');
  });

  it('adds one', async () => {
    render(<MyAssistantMemoryDialog open onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('endo.myMemory.addLabel'), { target: { value: '  Show amounts in millions ' } });
    fireEvent.click(screen.getByRole('button', { name: 'endo.myMemory.add' }));
    await waitFor(() => expect(addAsync).toHaveBeenCalledWith('Show amounts in millions'));
  });

  it('shows why a memory was refused', async () => {
    addAsync.mockRejectedValueOnce(new MockMemoryError('refused', 'secret'));
    render(<MyAssistantMemoryDialog open onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('endo.myMemory.addLabel'), { target: { value: 'my password is x' } });
    fireEvent.click(screen.getByRole('button', { name: 'endo.myMemory.add' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('endo.myMemory.error.secret');
  });

  it('deletes one after confirming', async () => {
    render(<MyAssistantMemoryDialog open onClose={vi.fn()} />);
    fireEvent.click(screen.getAllByRole('button', { name: 'endo.myMemory.delete' })[1]!);
    fireEvent.click(screen.getAllByRole('button', { name: 'endo.myMemory.delete' }).at(-1)!);
    await waitFor(() => expect(deleteAsync).toHaveBeenCalledWith(2));
    expect(clearAsync).not.toHaveBeenCalled();
  });

  it('deletes all after confirming', async () => {
    render(<MyAssistantMemoryDialog open onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'endo.myMemory.deleteAll' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'endo.myMemory.deleteAll' }).at(-1)!);
    await waitFor(() => expect(clearAsync).toHaveBeenCalledTimes(1));
    expect(deleteAsync).not.toHaveBeenCalled();
  });

  it('renders nothing when closed', () => {
    const { container } = render(<MyAssistantMemoryDialog open={false} onClose={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });
});
