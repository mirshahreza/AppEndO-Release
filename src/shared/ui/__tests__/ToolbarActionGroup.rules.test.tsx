/**
 * @vitest-environment jsdom
 */
import * as React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { ViewportTierContext } from '../../lib/ViewportTierProvider';
import type { ViewportTier } from '../../lib/viewportTokens';
import {
  planToolbarActions,
  ToolbarActionGroup,
  TOOLBAR_MAX_VISIBLE_ACTIONS,
  type ToolbarActionItem,
} from '../ToolbarActionGroup';
import { ToolbarBatchBar } from '../ToolbarBatchBar';
import { DialogFooter } from '../dialog/DialogFooter';

afterEach(() => {
  cleanup();
});

const action = (id: string, extra: Partial<ToolbarActionItem> = {}): ToolbarActionItem => ({
  id,
  label: `Label ${id}`,
  icon: <span aria-hidden="true">i</span>,
  onClick: vi.fn(),
  ...extra,
});

const ids = (items: readonly ToolbarActionItem[]) => items.map((item) => item.id);

const renderAtTier = (tier: ViewportTier, node: React.ReactNode) =>
  render(<ViewportTierContext.Provider value={tier}>{node}</ViewportTierContext.Provider>);

describe('planToolbarActions (ui.toolbar.overflow-priority)', () => {
  const actions = [
    action('low-a'),
    action('high-b', { priority: 'high' }),
    action('always-c', { priority: 'always' }),
  ];

  it('keeps only always actions on phone and tablet', () => {
    for (const tier of ['phone', 'tablet'] as const) {
      const plan = planToolbarActions({ actions, tier });
      expect(ids(plan.visible)).toEqual(['always-c']);
      expect(ids(plan.overflow)).toEqual(['low-a', 'high-b']);
    }
  });

  it('shows always and high at lg, low folds into the menu', () => {
    const plan = planToolbarActions({ actions, tier: 'desktop' });
    expect(ids(plan.visible)).toEqual(['high-b', 'always-c']);
    expect(ids(plan.overflow)).toEqual(['low-a']);
  });

  it('shows everything from xl within the visible limit', () => {
    const plan = planToolbarActions({ actions, tier: 'wide' });
    expect(ids(plan.visible)).toEqual(['low-a', 'high-b', 'always-c']);
    expect(plan.overflow).toEqual([]);
  });

  it('caps visible actions, moving low before high and starting at the bar start', () => {
    const many = [
      action('low-1'),
      action('high-2', { priority: 'high' }),
      action('low-3'),
      action('low-4'),
      action('low-5'),
      action('always-6', { priority: 'always' }),
    ];
    const plan = planToolbarActions({ actions: many, tier: 'wide', reservedSlots: 1 });
    expect(plan.visible).toHaveLength(TOOLBAR_MAX_VISIBLE_ACTIONS - 1);
    expect(ids(plan.visible)).toEqual(['high-2', 'low-4', 'low-5', 'always-6']);
    expect(ids(plan.overflow)).toEqual(['low-1', 'low-3']);
  });

  it('moves grouped actions into the menu together', () => {
    const grouped = [
      action('undo', { group: 'history' }),
      action('redo', { group: 'history' }),
      action('high-1', { priority: 'high' }),
      action('high-2', { priority: 'high' }),
      action('high-3', { priority: 'high' }),
      action('run', { priority: 'always' }),
    ];
    const plan = planToolbarActions({ actions: grouped, tier: 'wide' });
    expect(ids(plan.visible)).toEqual(['high-1', 'high-2', 'high-3', 'run']);
    expect(ids(plan.overflow)).toEqual(['undo', 'redo']);
  });

  it('dense toolbars keep non-always actions in the menu on every tier', () => {
    const plan = planToolbarActions({ actions, tier: 'wide', overflowSecondary: 'always' });
    expect(ids(plan.visible)).toEqual(['always-c']);
  });
});

describe('ToolbarActionGroup', () => {
  it('labels actions from lg and keeps allowlisted glyphs icon-only', () => {
    renderAtTier(
      'wide',
      <ToolbarActionGroup
        actions={[action('export'), action('settings', { iconOnly: 'settings' })]}
      />,
    );
    expect(screen.getByRole('button', { name: 'Label export' })).toHaveTextContent('Label export');
    const settings = screen.getByRole('button', { name: 'Label settings' });
    expect(settings.textContent?.replace('i', '').trim()).toBe('');
  });

  it('renders create last with Plus + label from lg and icon-only below lg', () => {
    renderAtTier(
      'wide',
      <ToolbarActionGroup
        actions={[
          action('new-user', { intent: 'create', label: 'New user' }),
          action('export', { priority: 'high' }),
        ]}
      />,
    );
    const buttons = screen.getAllByRole('button');
    expect(buttons.at(-1)).toHaveTextContent('New user');
    cleanup();

    renderAtTier(
      'phone',
      <ToolbarActionGroup actions={[action('new-user', { intent: 'create', label: 'New user' })]} />,
    );
    const create = screen.getByRole('button', { name: 'New user' });
    expect(create).not.toHaveTextContent('New user');
  });

  it('never shows a menu with one item', () => {
    renderAtTier('desktop', <ToolbarActionGroup actions={[action('low-only')]} />);
    expect(screen.queryByRole('button', { name: 'More actions' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Label low-only' })).toBeInTheDocument();
  });

  it('keeps every control in the Tab order when it has fewer than 3 controls', () => {
    renderAtTier('wide', <ToolbarActionGroup actions={[action('a'), action('b')]} />);
    expect(screen.queryByRole('toolbar')).toBeNull();
    for (const button of screen.getAllByRole('button')) {
      expect(button).not.toHaveAttribute('tabindex', '-1');
    }
  });

  it('is a toolbar with one Tab stop and arrow-key movement once it has 3+ controls', () => {
    renderAtTier(
      'wide',
      <ToolbarActionGroup
        actions={[action('a', { priority: 'high' }), action('b', { priority: 'high' }), action('c', { priority: 'high' })]}
        ariaLabel="Users actions"
      />,
    );
    const toolbar = screen.getByRole('toolbar', { name: 'Users actions' });
    const [first, second, third] = screen.getAllByRole('button');
    expect(first).toHaveAttribute('tabindex', '0');
    expect(second).toHaveAttribute('tabindex', '-1');

    first!.focus();
    fireEvent.keyDown(first!, { key: 'ArrowRight' });
    expect(second).toHaveFocus();
    expect(second).toHaveAttribute('tabindex', '0');
    fireEvent.keyDown(second!, { key: 'End' });
    expect(third).toHaveFocus();
    fireEvent.keyDown(third!, { key: 'ArrowRight' });
    expect(first).toHaveFocus();
    fireEvent.keyDown(first!, { key: 'Home' });
    expect(first).toHaveFocus();
    expect(toolbar).toBeInTheDocument();
  });
});

describe('ToolbarBatchBar (ui.toolbar.batch-bar)', () => {
  it('renders nothing without a selection', () => {
    renderAtTier(
      'wide',
      <ToolbarBatchBar selectedCount={0} selectionLabel="0 selected" actions={[]} onClearSelection={vi.fn()} />,
    );
    expect(screen.queryByTestId('toolbar-batch-bar')).toBeNull();
  });

  it('shows the count, labeled actions and Clear selection; Escape clears', () => {
    const onClear = vi.fn();
    renderAtTier(
      'wide',
      <ToolbarBatchBar
        selectedCount={2}
        selectionLabel="2 selected"
        actions={[action('archive')]}
        onClearSelection={onClear}
      />,
    );
    expect(screen.getByRole('toolbar')).toHaveTextContent('2 selected');
    expect(screen.getByRole('button', { name: /Label archive/ })).toBeInTheDocument();
    const clear = screen.getByRole('button', { name: /Clear selection/ });
    fireEvent.keyDown(clear, { key: 'Escape' });
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it('folds actions into ⋯ but keeps one toolbar', () => {
    renderAtTier(
      'phone',
      <ToolbarBatchBar
        selectedCount={1}
        selectionLabel="1 selected"
        actions={[action('read'), action('restore'), action('delete', { priority: 'always' })]}
        onClearSelection={vi.fn()}
      />,
    );
    expect(screen.getAllByRole('toolbar')).toHaveLength(1);
    expect(screen.getByRole('button', { name: /Label delete/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Label read/ })).toBeNull();
  });
});

describe('DialogFooter (ui.dialog.footers)', () => {
  it('pins auxiliary actions to the logical start before Cancel and the primary', () => {
    render(
      <DialogFooter start={<button type="button">Delete</button>}>
        <button type="button">Cancel</button>
        <button type="button">Save</button>
      </DialogFooter>,
    );
    const names = screen.getAllByRole('button').map((button) => button.textContent);
    expect(names).toEqual(['Delete', 'Cancel', 'Save']);
    expect(screen.getByText('Delete').parentElement).toHaveAttribute('data-dialog-footer-start');
  });
});

describe('ToolbarActionGroup phone order', () => {
  it('keeps a folded-in Refresh last when it is the only overflow item', () => {
    renderAtTier(
      'phone',
      <ToolbarActionGroup
        actions={[action('new-user', { intent: 'create', label: 'New user' })]}
        compactOverflowActions={[action('refresh', { iconOnly: 'refresh', label: 'Refresh' })]}
      />,
    );
    const names = screen.getAllByRole('button').map((button) => button.getAttribute('aria-label'));
    expect(names).toEqual(['New user', 'Refresh']);
  });
});
