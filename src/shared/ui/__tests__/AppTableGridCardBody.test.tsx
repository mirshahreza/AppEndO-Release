/**
 * @vitest-environment jsdom
 */
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { AppTableGridColumnDef } from '../../lib/appTableGridQuery';
import { resolveCardLayout } from '../../lib/appTableGridCardLayout';
import { AppTableGridCardItem, DEFAULT_APP_TABLE_GRID_CARD_CHROME } from '../AppTableGridCardBody';

type Row = { id: number; name: string };

const column = (
  id: string,
  role: 'title' | 'media' | 'actions',
  renderCell: (row: Row) => React.ReactNode,
): AppTableGridColumnDef<Row> => ({ id, label: id, card: { role }, renderCell });

const renderCard = (
  columns: AppTableGridColumnDef<Row>[],
  props: Partial<React.ComponentProps<typeof AppTableGridCardItem<Row>>> = {},
) => render(
  <AppTableGridCardItem<Row>
    layout={resolveCardLayout(columns, 'phone')}
    row={{ id: 1, name: 'Sara' }}
    textSizeClass="text-xs"
    chrome={DEFAULT_APP_TABLE_GRID_CARD_CHROME}
    cardActionsMaxVisible={2}
    {...props}
  />,
);

const title = column('name', 'title', (row) => row.name);

describe('AppTableGridCardItem', () => {
  afterEach(cleanup);

  it('stretches a picture, not a picture with a caption', () => {
    renderCard([column('photo', 'media', () => <span data-testid="picture"><img alt="" /></span>), title]);
    expect(screen.getByTestId('picture').parentElement?.className).toContain('overflow-hidden');
    cleanup();

    renderCard([column('photo', 'media', (row) => <span data-testid="picture"><img alt="" />Member {row.id}</span>), title]);
    expect(screen.getByTestId('picture').parentElement?.className).not.toContain('overflow-hidden');
  });

  it('shows the actions column when the grid passes no row-action list', () => {
    const actions = column('actions', 'actions', () => <button type="button">Edit</button>);
    renderCard([title, actions]);
    expect(screen.getByRole('button', { name: 'Edit' })).toBeTruthy();
    cleanup();

    renderCard([title, actions], { getCardRowActions: () => [] });
    expect(screen.queryByRole('button', { name: 'Edit' })).toBeNull();
  });
});
