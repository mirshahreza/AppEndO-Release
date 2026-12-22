// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, screen } from '@testing-library/react';
import { renderWithQueryClient as render } from '../../../test-support/renderWithProviders';
import { FormField } from '../FormSection';
import { UiInputCore as UiInput } from '../HeroFieldControls';

const noop = () => undefined;
const names = () => screen.getAllByRole('textbox').map((node) => node.getAttribute('aria-label'));

describe('FormField accessible name', () => {
  afterEach(() => cleanup());

  it('names its control after the visible label, before the placeholder', () => {
    render(<FormField label="City"><UiInput value="" placeholder="Tehran" onChange={noop} /></FormField>);
    expect(names()).toEqual(['City']);
  });

  it('keeps an explicit ariaLabel', () => {
    render(<FormField label="City"><UiInput value="" ariaLabel="Home city" onChange={noop} /></FormField>);
    expect(names()).toEqual(['Home city']);
  });

  it('does not give one label to several unnamed controls', () => {
    render(
      <FormField label="Range">
        <div>
          <UiInput value="" placeholder="From" onChange={noop} />
          <UiInput value="" placeholder="To" onChange={noop} />
        </div>
      </FormField>,
    );
    expect(names()).toEqual(['From', 'To']);
  });

  it('labels the one control that has no name of its own', () => {
    render(
      <FormField label="Length">
        <div>
          <UiInput value="" onChange={noop} />
          <UiInput value="" ariaLabel="Unit" onChange={noop} />
        </div>
      </FormField>,
    );
    expect(names()).toEqual(['Length', 'Unit']);
  });
});
