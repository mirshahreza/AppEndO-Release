// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SemVerInput } from '../SemVerInput';
import { SideBySideTransferList } from '../SideBySideTransferList';

afterEach(cleanup);

it('moves a row with its button, and gives a locked row none', () => {
  const onMoveToRight = vi.fn();
  const onMoveToLeft = vi.fn();
  render(
    <SideBySideTransferList
      listId="sample"
      leftTitle="Available"
      rightTitle="Chosen"
      columns={[{ key: 'name', label: 'Name' }]}
      leftItems={[{ id: 'a', cells: [<bdi>Orders</bdi>] }]}
      rightItems={[{ id: 'b', cells: ['Invoices'] }, { id: 'c', cells: ['Kept'], locked: true }]}
      onMoveToRight={onMoveToRight}
      onMoveToLeft={onMoveToLeft}
    />,
  );
  const [add, remove, ...rest] = screen.getAllByRole('button');
  expect(rest).toHaveLength(0);
  expect(add.getAttribute('aria-label')).toContain('Orders');
  fireEvent.click(add);
  fireEvent.click(remove);
  expect(onMoveToRight).toHaveBeenCalledExactlyOnceWith('a');
  expect(onMoveToLeft).toHaveBeenCalledExactlyOnceWith('b');
  fireEvent.doubleClick(screen.getByText('Orders'));
  expect(onMoveToRight).toHaveBeenCalledTimes(2);
});

it('keeps the version left to right in every culture', () => {
  render(<div dir="rtl"><SemVerInput value="1.2.3" onChange={() => undefined} ariaLabel="Version" /></div>);
  expect(screen.getByRole('group').getAttribute('dir')).toBe('ltr');
  expect(screen.getAllByRole('textbox').map((input) => (input as HTMLInputElement).value)).toEqual(['1', '2', '3']);
});
