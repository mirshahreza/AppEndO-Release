// @vitest-environment jsdom

import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { AgentTodoListWidget } from '../AgentTodoListWidget';

vi.mock('../../../../core/culture/CultureContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../../core/culture/CultureContext')>()),
  useCultureT: () => (key: string) => key,
}));

describe('AgentTodoListWidget', () => {
  afterEach(() => {
    cleanup();
  });

  it('shows only the progress until the user opens the list', () => {
    render(
      <AgentTodoListWidget
        todos={[
          { id: '1', title: 'Read function', status: 'completed' },
          { id: '2', title: 'Draft UI', status: 'in_progress' },
        ]}
      />,
    );

    expect(screen.getByTestId('agent-todo-list')).toBeInTheDocument();
    expect(screen.getByText('1/2')).toBeInTheDocument();
    expect(screen.queryByText('Read function')).toBeNull();

    fireEvent.click(screen.getByRole('button'));
    expect(screen.getByText('Read function')).toBeInTheDocument();
    expect(screen.getByText('Draft UI')).toBeInTheDocument();
  });
});
