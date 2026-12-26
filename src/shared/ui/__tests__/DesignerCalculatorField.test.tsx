// @vitest-environment jsdom

import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DesignerCalculatorField } from '../DesignerFormFields';

afterEach(() => {
  vi.unstubAllGlobals();
  cleanup();
});

const calculate = (expression: string, decimalPlaces = -1): string => {
  const onChange = vi.fn();
  render(<DesignerCalculatorField ariaLabel="Sum" showKeypad decimalPlaces={decimalPlaces} onChange={onChange} />);
  fireEvent.change(screen.getByLabelText('Sum'), { target: { value: expression } });
  // The content policy blocks code made from text (#327 C5).
  const blocked = vi.fn(() => { throw new EvalError('blocked by the content policy'); });
  vi.stubGlobal('Function', blocked);
  fireEvent.click(screen.getByRole('button', { name: '=' }));
  vi.unstubAllGlobals();
  expect(blocked).not.toHaveBeenCalled();
  const value = String(onChange.mock.calls.at(-1)?.[0]);
  cleanup();
  return value;
};

describe('DesignerCalculatorField', () => {
  it('calculates what is typed', () => {
    expect(calculate('2+3*4')).toBe('14');
    expect(calculate('(2+3)*4 - -1')).toBe('21');
    expect(calculate('10/4%2')).toBe('0.5');
    expect(calculate('.5+1.25', 2)).toBe('1.75');
  });

  it('keeps the text when it is not a sum', () => {
    expect(calculate('2+')).toBe('2+');
    expect(calculate('1/0')).toBe('1/0');
  });
});
