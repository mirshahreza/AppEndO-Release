// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppDialogShell } from '../dialog/AppDialogShell';
import { StepWizardShell } from '../StepWizardShell';

afterEach(cleanup);

const shells: Array<[string, (onClose: () => void) => React.ReactElement, () => HTMLElement]> = [
  ['dialog', (close) => (
    <AppDialogShell onBackdropClick={close} ariaLabel="Shell"><button type="button">Inside</button></AppDialogShell>
  ), () => screen.getByRole('dialog').parentElement!],
  ['designer dialog', (close) => (
    <AppDialogShell backdrop="designer" onBackdropClick={close} ariaLabel="Shell"><button type="button">Inside</button></AppDialogShell>
  ), () => document.querySelector<HTMLElement>('[data-designer-dialog-backdrop]')!],
  ['wizard', (close) => (
    <StepWizardShell title="Shell" steps={[{ title: 'One' }]} currentStep={0} onStepChange={() => undefined} onClose={() => undefined} onBackdropClick={close} onFinish={() => undefined}>
      <button type="button">Inside</button>
    </StepWizardShell>
  ), () => document.querySelector<HTMLElement>('[data-step-wizard-backdrop]')!],
];

describe.each(shells)('click on the backdrop of a %s', (_name, view, backdrop) => {
  it('closes only when the press began there too', () => {
    const close = vi.fn();
    render(view(close));
    // The panel shrank under the pointer: pressed inside, released on the backdrop.
    fireEvent.mouseDown(screen.getByText('Inside'));
    fireEvent.click(backdrop());
    expect(close).not.toHaveBeenCalled();
    fireEvent.mouseDown(backdrop());
    fireEvent.click(backdrop());
    expect(close).toHaveBeenCalledTimes(1);
  });
});
