// @vitest-environment jsdom
import React from 'react';
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UiWhereBuilder } from '../UiWhereBuilder';
import { createWhereCondition, createWhereGroup } from '../whereBuilderModel';

describe('UiWhereBuilder condition row', () => {
  afterEach(cleanup);

  it('stacks the fields in a narrow container and keeps the remove button beside them', () => {
    const onChange = vi.fn();
    render(
      <UiWhereBuilder
        value={createWhereGroup('and', [createWhereCondition('name', 'eq', 'x')])}
        onChange={onChange}
        fields={[{ id: 'name', label: 'Name' }]}
      />,
    );
    const remove = screen.getByRole('button', { name: 'Remove condition' });
    const row = remove.closest('.\\@container')!;
    expect(row).toHaveClass('flex-row');
    expect(row.firstElementChild).toHaveClass('grid-cols-1');
    expect(remove.parentElement).toHaveClass('shrink-0');

    fireEvent.click(remove);
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ children: [] }));
  });
});
