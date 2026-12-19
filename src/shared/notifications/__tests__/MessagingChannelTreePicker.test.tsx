/**
 * @vitest-environment jsdom
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MessagingChannelTreePicker, type MessagingChannelPickerItem } from '../MessagingChannelTreePicker';

const ITEMS: MessagingChannelPickerItem[] = [
  { channel: 'HTTP:sms00001', kind: 'HTTP', name: 'Main SMS' },
  { channel: 'IN_APP:platform', kind: 'IN_APP', name: 'In-app' },
  { channel: 'EMAIL:platform', kind: 'EMAIL', name: 'Email' },
  { channel: 'EMAIL:mail0001', kind: 'EMAIL', name: 'Support mail', disabledReason: 'This person has no email address.' },
  { channel: 'EMAIL:mail0002', kind: 'EMAIL', name: 'Sales mail' },
];

const renderPicker = (value: MessagingChannelPickerItem['channel'][], onChange = vi.fn()) => {
  render(
    <MessagingChannelTreePicker
      items={ITEMS}
      value={value}
      onChange={onChange}
      kindLabel={(kind) => `Kind ${kind}`}
    />,
  );
  return onChange;
};

const checkbox = (label: string): HTMLInputElement => screen.getByRole('checkbox', { name: new RegExp(label) }) as HTMLInputElement;

describe('MessagingChannelTreePicker', () => {
  afterEach(() => {
    cleanup();
  });

  it('groups channels by kind in a fixed order and shows the reason of a channel that cannot be used', () => {
    renderPicker([]);
    const groups = screen.getAllByText(/^Kind /).map((node) => node.textContent);
    expect(groups).toEqual(['Kind IN_APP', 'Kind EMAIL', 'Kind HTTP']);
    expect(screen.getByText('This person has no email address.')).toBeTruthy();
    expect(checkbox('Support mail').disabled).toBe(true);
  });

  it('a group checkbox picks every usable channel of that kind and keeps the item order', () => {
    const onChange = renderPicker(['HTTP:sms00001']);
    fireEvent.click(checkbox('Kind EMAIL'));
    expect(onChange).toHaveBeenCalledWith(['HTTP:sms00001', 'EMAIL:platform', 'EMAIL:mail0002']);
  });

  it('a full group is checked and clicking it clears that kind only', () => {
    const onChange = renderPicker(['IN_APP:platform', 'EMAIL:platform', 'EMAIL:mail0002']);
    expect(checkbox('Kind EMAIL').checked).toBe(true);
    expect(screen.getByText('2/3')).toBeTruthy();
    fireEvent.click(checkbox('Kind EMAIL'));
    expect(onChange).toHaveBeenCalledWith(['IN_APP:platform']);
  });

  it('a single channel toggles on its own', () => {
    const onChange = renderPicker(['IN_APP:platform']);
    fireEvent.click(checkbox('Sales mail'));
    expect(onChange).toHaveBeenCalledWith(['IN_APP:platform', 'EMAIL:mail0002']);
  });
});
