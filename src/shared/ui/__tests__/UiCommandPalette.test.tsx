// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import { UiCommandPalette } from '../UiCommandPalette';

describe('UiCommandPalette rows', () => {
  afterEach(() => cleanup());

  it('shows plain rows that are tinted only on hover, press or focus', () => {
    const onAction = vi.fn();
    render(<UiCommandPalette defaultOpen items={[{ id: 'new', label: 'New order', hint: 'N' }]} onAction={onAction} />);

    const row = screen.getByRole('button', { name: /New order/ });
    const restingFills = row.className.split(/\s+/).filter((name) => name.startsWith('bg-'));
    expect(restingFills).toEqual([]);

    fireEvent.click(row);
    expect(onAction).toHaveBeenCalledWith('new');
  });
});
