// @vitest-environment jsdom
import React, { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { AppDialogShell } from '../dialog/AppDialogShell';

const Host: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Open it</button>
      <AppDialogShell open={open} onClose={() => setOpen(false)} ariaLabel="Sample" size="md">
        {children}
      </AppDialogShell>
    </>
  );
};

afterEach(cleanup);

const openDialog = () => {
  const opener = screen.getByRole('button', { name: 'Open it' });
  opener.focus();
  fireEvent.click(opener);
  return screen.getByRole('dialog', { name: 'Sample' });
};

describe('AppDialogShell focus', () => {
  it('starts on the first text field and returns to the opener on Escape', () => {
    render(<Host><button type="button">Close</button><input aria-label="Name" /></Host>);
    openDialog();
    expect(document.activeElement).toBe(screen.getByLabelText('Name'));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Open it' }));
  });

  it('focuses the panel when there is no field', () => {
    render(<Host><button type="button">Close</button></Host>);
    const dialog = openDialog();
    expect(document.activeElement).toBe(dialog);
  });

  it('keeps the focus a child asked for, and still returns to the opener', () => {
    render(<Host><input aria-label="Name" /><button type="button" autoFocus>Cancel</button></Host>);
    openDialog();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Open it' }));
  });

  it('keeps Tab inside the dialog', () => {
    render(<Host><button type="button">First</button><button type="button">Last</button></Host>);
    openDialog();
    fireEvent.keyDown(document.activeElement!, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Last' }));
    fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'First' }));
  });

  it('follows a field that replaces its lazy placeholder', async () => {
    const LazyField: React.FC = () => {
      const [ready, setReady] = useState(false);
      React.useEffect(() => {
        const timer = setTimeout(() => setReady(true), 10);
        return () => clearTimeout(timer);
      }, []);
      return ready ? <div><input aria-label="Real" /></div> : <input aria-label="Placeholder" />;
    };
    render(<Host><LazyField /></Host>);
    openDialog();
    expect(document.activeElement).toBe(screen.getByLabelText('Placeholder'));
    const real = await screen.findByLabelText('Real');
    await waitFor(() => expect(document.activeElement).toBe(real));
  });
});
