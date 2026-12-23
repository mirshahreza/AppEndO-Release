// @vitest-environment jsdom
import * as React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PlatformRouteBinding } from '../../../shared/api/contracts/platform/types';
import { useEditorUnsavedChanges } from '../../../shared/context/EditorCloseGuardContext';

const Editor = () => {
  const [dirty, setDirty] = React.useState(false);
  useEditorUnsavedChanges(dirty);
  return (
    <>
      <button type="button" onClick={() => setDirty(true)}>change</button>
      <button type="button" onClick={() => setDirty(false)}>save</button>
    </>
  );
};

vi.mock('../DynamicOutlet', () => ({ DynamicOutlet: () => <Editor /> }));

const { ProductPortalEditorDialog } = await import('../ProductPortalEditorDialog');

const Path = () => <output data-testid="path">{useLocation().pathname}</output>;
const path = () => screen.getByTestId('path').textContent;
const LIST = '/ir/shop/orders';

const open = () => render(
  <MemoryRouter initialEntries={[`${LIST}/edit/1`]}>
    <ProductPortalEditorDialog
      binding={{ id: 1, mountId: 'm', routePattern: 'orders/edit/:id', pageKey: 'order', enabled: true } as PlatformRouteBinding}
      listPath={LIST}
    />
    <Path />
  </MemoryRouter>,
);
const pressEscape = () => fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

describe('closing a product portal editor', () => {
  afterEach(cleanup);

  it('closes at once when nothing is unsaved, also after a save', () => {
    open();
    click('change');
    click('save');
    click('Close');
    expect(path()).toBe(LIST);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('asks before the close button drops unsaved changes', () => {
    open();
    click('change');
    click('Close');
    expect(path()).toBe(`${LIST}/edit/1`);
    click('Keep editing');
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(path()).toBe(`${LIST}/edit/1`);

    click('Close');
    click('Close without saving');
    expect(path()).toBe(LIST);
  });

  it('asks on Escape too, and a second Escape only closes the question', () => {
    open();
    click('change');
    pressEscape();
    expect(screen.getByRole('alertdialog')).toBeTruthy();
    pressEscape();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(path()).toBe(`${LIST}/edit/1`);
  });
});
