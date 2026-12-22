// @vitest-environment jsdom
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AppTableGridCardBody } from '../AppTableGridCardBody';
import { resolveCardLayout } from '../../lib/appTableGridCardLayout';

describe('AppTableGridCardBody selection', () => {
  it('shows the selection control on each card only when selection is on', () => {
    const onPick = vi.fn();
    const layout = resolveCardLayout(
      [{ id: 'title', label: 'Title', renderCell: (row: { id: string }) => row.id }],
      'phone',
    );
    const props = {
      layout,
      rows: [{ id: 'a' }, { id: 'b' }],
      getRowKey: (row: { id: string }) => row.id,
      scrollRef: React.createRef<HTMLDivElement>(),
    };
    const { rerender } = render(<AppTableGridCardBody {...props} />);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    rerender(
      <AppTableGridCardBody
        {...props}
        renderSelection={(row) => <button type="button" onClick={() => onPick(row.id)}>pick {row.id}</button>}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'pick b' }));
    expect(onPick).toHaveBeenCalledWith('b');
  });
});
