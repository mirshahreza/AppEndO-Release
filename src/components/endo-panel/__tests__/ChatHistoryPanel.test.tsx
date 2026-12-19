// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import type { AiChatSessionSummary } from '../../../shared/api/contracts/ai/chatHistoryTypes';
import { ChatHistoryDeleteAllConfirmModal, ChatHistoryPanel } from '../ChatHistoryPanel';

vi.mock('../../../core/culture/CultureContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../core/culture/CultureContext')>()),
  useCultureT: () => (key: string) => key,
}));

/** #31 decision 27 — chat history: export one or all, delete all after a confirm. */

const session = (id: number, title: string): AiChatSessionSummary => ({
  id,
  title,
  modelId: null,
  agentCapabilityScope: { enabledCapabilityPackIds: [], enabledMcpServerIds: [] } as unknown as AiChatSessionSummary['agentCapabilityScope'],
  messageCount: 2,
  totalInputTokens: 0,
  totalOutputTokens: 0,
  createdAt: '2026-12-18T10:00:00.000Z',
  updatedAt: '2026-12-18T10:00:00.000Z',
});

afterEach(cleanup);

const renderPanel = (overrides: Partial<React.ComponentProps<typeof ChatHistoryPanel>> = {}) => {
  const props: React.ComponentProps<typeof ChatHistoryPanel> = {
    items: [session(3, 'Sales report'), session(2, 'Budget')],
    activeSessionId: null,
    filterQuery: '',
    onFilterQueryChange: vi.fn(),
    isLoading: false,
    isLoadingSession: false,
    deletePendingId: null,
    onSelectSession: vi.fn(),
    onRequestDelete: vi.fn(),
    onExport: vi.fn(),
    onRequestDeleteAll: vi.fn(),
    isDeletingAll: false,
    onClose: vi.fn(),
    ...overrides,
  };
  render(<ChatHistoryPanel {...props} />);
  return props;
};

describe('ChatHistoryPanel export and delete all', () => {
  it('exports all as JSON or Markdown and one chat as Markdown', () => {
    const props = renderPanel();
    fireEvent.click(screen.getByRole('button', { name: /endo\.chat\.history\.exportJson/ }));
    fireEvent.click(screen.getByRole('button', { name: /endo\.chat\.history\.exportMarkdown/ }));
    fireEvent.click(screen.getAllByRole('button', { name: 'endo.chat.history.exportAria' })[0]!);
    expect(props.onExport).toHaveBeenNthCalledWith(1, 'json');
    expect(props.onExport).toHaveBeenNthCalledWith(2, 'md');
    expect(props.onExport).toHaveBeenNthCalledWith(3, 'md', 3);
  });

  it('asks for delete all and disables it with no chats', () => {
    const props = renderPanel();
    fireEvent.click(screen.getByRole('button', { name: /endo\.chat\.history\.deleteAll/ }));
    expect(props.onRequestDeleteAll).toHaveBeenCalledTimes(1);
    cleanup();
    renderPanel({ items: [] });
    expect(screen.getByRole('button', { name: /endo\.chat\.history\.deleteAll/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: /endo\.chat\.history\.exportJson/ })).toBeDisabled();
  });

  it('the delete-all confirm deletes only on confirm', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(<ChatHistoryDeleteAllConfirmModal open onCancel={onCancel} onConfirm={onConfirm} />);
    expect(screen.getByText('endo.chat.deleteAll.question')).toBeInTheDocument();
    expect(onConfirm).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /endo\.chat\.history\.deleteAll/ }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
