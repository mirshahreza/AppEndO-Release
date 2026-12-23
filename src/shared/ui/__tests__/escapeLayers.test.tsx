// @vitest-environment jsdom
import React, { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppGridRowActions } from '../AppGridRowActions';
import { AiTextContextMenu } from '../ai-field-assist/AiTextContextMenu';
import { AppDialogShell } from '../dialog/AppDialogShell';
import { FooterLabelDropdown } from '../FooterLabelDropdown';
import { UiRadioGroup } from '../HeroFieldControls';
import { ShellResponsivePopover } from '../shell-foundation/ShellResponsivePopover';
import { UiCombobox } from '../UiCombobox';
import { UiSelectMenu } from '../UiSelectMenu';

afterEach(cleanup);

const escape = () => fireEvent.keyDown(document.activeElement ?? window, { key: 'Escape' });

const Nested: React.FC<{ innerBusy?: boolean }> = ({ innerBusy = false }) => {
  const [outer, setOuter] = useState(true);
  const [inner, setInner] = useState(false);
  return (
    <AppDialogShell open={outer} onClose={() => setOuter(false)} ariaLabel="Outer">
      <button type="button" onClick={() => setInner(true)}>Open inner</button>
      <AppDialogShell open={inner} closeOnEscape={!innerBusy} onClose={() => setInner(false)} ariaLabel="Inner">
        <button type="button">Ok</button>
      </AppDialogShell>
    </AppDialogShell>
  );
};

describe('Escape layers', () => {
  it('closes only the topmost dialog', () => {
    render(<Nested />);
    fireEvent.click(screen.getByText('Open inner'));
    escape();
    expect(screen.queryByRole('dialog', { name: 'Inner' })).toBeNull();
    expect(screen.queryByRole('dialog', { name: 'Outer' })).not.toBeNull();
    escape();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('keeps the dialog below when the top one refuses Escape', () => {
    render(<Nested innerBusy />);
    fireEvent.click(screen.getByText('Open inner'));
    escape();
    expect(screen.queryAllByRole('dialog')).toHaveLength(2);
  });

  it('closes a menu before the dialog around it', () => {
    const onClose = vi.fn();
    render(
      <AppDialogShell onClose={onClose} ariaLabel="Host">
        <FooterLabelDropdown value={1} options={[{ value: 1, label: 'One' }, { value: 2, label: 'Two' }]} onChange={() => undefined} ariaLabel="Size" />
      </AppDialogShell>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Size' }));
    escape();
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('Menu focus', () => {
  it('enters the row overflow menu, moves with the arrows and returns to the trigger', async () => {
    const action = (id: string) => ({ id, label: id, icon: null, onClick: () => undefined });
    render(<AppGridRowActions maxVisible={1} actions={[action('one'), action('two'), action('three')]} />);
    const trigger = screen.getAllByRole('button').find((button) => button.getAttribute('aria-haspopup') === 'menu')!;
    fireEvent.click(trigger);
    const items = screen.getAllByRole('menuitem');
    await waitFor(() => expect(document.activeElement).toBe(items[0]));
    fireEvent.keyDown(items[0], { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[1]);
    escape();
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('returns to the text field and keeps its selection when a context menu closes', async () => {
    render(
      <AiTextContextMenu actionsEnabled getText={() => 'hello'} getSelection={() => null} onApply={() => undefined}>
        <textarea aria-label="Note" defaultValue="hello world" />
      </AiTextContextMenu>,
    );
    const field = screen.getByLabelText<HTMLTextAreaElement>('Note');
    field.focus();
    field.setSelectionRange(0, 5);
    fireEvent.contextMenu(field);
    await waitFor(() => expect(document.activeElement?.getAttribute('role')).toBe('menuitem'));
    escape();
    expect(document.activeElement).toBe(field);
    expect([field.selectionStart, field.selectionEnd]).toEqual([0, 5]);
  });
});

describe('Selects and popovers', () => {
  it('reaches the options of a select inside a dialog and picks with the keyboard focus', async () => {
    const onPick = vi.fn();
    render(
      <AppDialogShell onClose={() => undefined} ariaLabel="Host">
        <UiSelectMenu ariaLabel="Field" selectedKey="b" options={[{ id: 'a', textValue: 'A', content: 'A' }, { id: 'b', textValue: 'B', content: 'B' }]} onSelectionChange={onPick} />
      </AppDialogShell>,
    );
    const trigger = screen.getByRole('button', { name: 'Field' });
    fireEvent.click(trigger);
    await waitFor(() => expect(document.activeElement?.textContent).toBe('B'));
    fireEvent.keyDown(document.activeElement!, { key: 'Home' });
    expect(document.activeElement?.textContent).toBe('A');
    fireEvent.click(document.activeElement!);
    expect(onPick).toHaveBeenCalledWith('a');
    expect(document.activeElement).toBe(trigger);
  });

  it('closes a menu on Tab and goes on from its trigger', async () => {
    render(<UiSelectMenu portaledMenu ariaLabel="Field" options={[{ id: 'a', textValue: 'A', content: 'A' }]} onSelectionChange={() => undefined} />);
    const trigger = screen.getByRole('button', { name: 'Field' });
    fireEvent.click(trigger);
    await waitFor(() => expect(document.activeElement?.textContent).toBe('A'));
    fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('moves focus into a popover opened from a button and back on Escape', () => {
    const Popover: React.FC = () => {
      const [open, setOpen] = useState(false);
      return (
        <ShellResponsivePopover open={open} onOpenChange={setOpen} portal ariaLabel="Panel" trigger={<button type="button">Open</button>}>
          <button type="button">Inside</button>
        </ShellResponsivePopover>
      );
    };
    render(<Popover />);
    const trigger = screen.getByText('Open');
    trigger.focus();
    fireEvent.click(trigger);
    expect(document.activeElement).toBe(screen.getByRole('dialog', { name: 'Panel' }));
    escape();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it('keeps what is typed over a selected combobox value', () => {
    const Combo: React.FC = () => {
      const [value, setValue] = useState('prod');
      return <UiCombobox ariaLabel="Env" value={value} onChange={(event) => setValue(event.target.value)} items={[{ id: 'prod', textValue: 'Production' }, { id: 'dev', textValue: 'Development' }]} />;
    };
    render(<Combo />);
    const input = screen.getByRole<HTMLInputElement>('combobox', { name: 'Env' });
    fireEvent.change(input, { target: { value: 'd' } });
    expect(input.value).toBe('d');
  });

  it('closes the combobox list after a pick, and empties the text for a parent that keeps no value', async () => {
    const items = [{ id: 'prod', textValue: 'Production' }, { id: 'dev', textValue: 'Development' }];
    const Combo: React.FC<{ keep: boolean }> = ({ keep }) => {
      const [value, setValue] = useState('');
      return <UiCombobox ariaLabel="Env" value={value} onChange={(event) => { if (keep) setValue(event.target.value); }} items={items} />;
    };
    const { unmount } = render(<Combo keep />);
    const pick = async () => {
      const input = screen.getByRole<HTMLInputElement>('combobox', { name: 'Env' });
      input.focus();
      fireEvent.keyDown(input, { key: 'ArrowDown' });
      await screen.findAllByRole('option');
      fireEvent.keyDown(input, { key: 'ArrowDown' });
      fireEvent.keyDown(input, { key: 'Enter' });
      return input;
    };
    const kept = await pick();
    await waitFor(() => expect(kept.getAttribute('aria-expanded')).toBe('false'));
    expect(items.map((item) => item.textValue)).toContain(kept.value);
    unmount();
    render(<Combo keep={false} />);
    const tags = await pick();
    await waitFor(() => expect(tags.value).toBe(''));
  });

  it('drops text that names no item when the combobox is left', () => {
    render(<UiCombobox ariaLabel="Env" items={[{ id: 'dev', textValue: 'Development' }]} />);
    const input = screen.getByRole<HTMLInputElement>('combobox', { name: 'Env' });
    input.focus();
    fireEvent.change(input, { target: { value: 'xyz' } });
    fireEvent.blur(input);
    expect(input.value).toBe('');
  });

  it('selects a radio by clicking its dot', () => {
    const onChange = vi.fn();
    const { container } = render(<UiRadioGroup ariaLabel="Mode" value="a" onChange={onChange} options={[{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]} />);
    fireEvent.click(container.querySelectorAll('[data-slot="radio-control"]')[1]);
    expect(onChange).toHaveBeenCalledWith('b');
  });
});
