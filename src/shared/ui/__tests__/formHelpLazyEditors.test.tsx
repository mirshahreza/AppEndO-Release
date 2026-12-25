// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('../../lib/useCanEditVocabContext', () => ({ useCanEditVocabContext: () => true }));
vi.mock('../../lib/useFormHelpTranslationSave', () => ({ useFormHelpTranslationSave: () => vi.fn() }));
vi.mock('../../api/queries/platformCrud', () => ({
  usePlatformCultureTranslationsQuery: () => ({ data: { masterBundle: { 'help.key': 'Saved help' } } }),
}));
vi.mock('../FormHelpEditDialog', () => ({
  FormHelpEditDialog: ({ initialValue, onClose }: { initialValue: string; onClose: () => void }) => (
    <button type="button" data-testid="editor" onClick={onClose}>{initialValue}</button>
  ),
}));

import { FieldHintTooltip } from '../FieldHintTooltip';
import { FormHelpAuthorTag } from '../FormHelpAuthorTag';

describe('form help loaded on demand', () => {
  afterEach(cleanup);

  it('opens the help editor with the saved text and closes it', async () => {
    render(<FormHelpAuthorTag helpKey="help.key" chipLabel="Help" />);
    expect(screen.queryByTestId('editor')).toBeNull();
    fireEvent.click(screen.getByText('Help'));
    const editor = await screen.findByTestId('editor');
    expect(editor.textContent).toBe('Saved help');
    fireEvent.click(editor);
    expect(screen.queryByTestId('editor')).toBeNull();
  });

  it('renders a Markdown hint once its renderer has loaded', async () => {
    render(<FieldHintTooltip label="Name" hint="Use **bold** text" markdown />);
    fireEvent.click(document.querySelector('button[aria-expanded]')!);
    expect((await screen.findByText('bold', {}, { timeout: 5000 })).tagName).toBe('STRONG');
  });
});
