// @vitest-environment jsdom
import React, { useEffect } from 'react';
import { act, render, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useDesignerRichTextEditor } from '../useDesignerRichTextEditor';

type EditorInstance = ReturnType<typeof useDesignerRichTextEditor>['editor'];

type HarnessProps = {
  value?: string;
  defaultValue?: string;
  syncExternalValue?: boolean;
  onChange: (next: string) => void;
  onEditor: (editor: EditorInstance) => void;
};

const Harness: React.FC<HarnessProps> = ({ value, defaultValue, syncExternalValue, onChange, onEditor }) => {
  const { editor } = useDesignerRichTextEditor({ value, defaultValue, syncExternalValue, onChange });
  useEffect(() => {
    onEditor(editor);
  }, [editor, onEditor]);
  return null;
};

const mountAndType = async (props: Omit<HarnessProps, 'onChange' | 'onEditor'>) => {
  const onChange = vi.fn();
  let current: EditorInstance = null;
  const onEditor = (editor: EditorInstance) => {
    current = editor;
  };
  render(<Harness {...props} onChange={onChange} onEditor={onEditor} />);
  await waitFor(() => expect(current).not.toBeNull());
  act(() => {
    current!.commands.insertContent('typed text');
  });
  return onChange;
};

describe('useDesignerRichTextEditor onChange (#499)', () => {
  it('reports typed text when the controlled value stays empty after mount', async () => {
    const onChange = await mountAndType({ value: '' });
    expect(onChange).toHaveBeenCalled();
    expect(onChange.mock.calls.at(-1)?.[0]).toContain('typed text');
  });

  it('reports typed text for an uncontrolled editor', async () => {
    const onChange = await mountAndType({ defaultValue: '' });
    expect(onChange.mock.calls.at(-1)?.[0]).toContain('typed text');
  });

  it('reports typed text when external value sync is off', async () => {
    const onChange = await mountAndType({ value: '', syncExternalValue: false });
    expect(onChange.mock.calls.at(-1)?.[0]).toContain('typed text');
  });

  it('does not report the initial external value as a user change', async () => {
    const onChange = vi.fn();
    let current: EditorInstance = null;
    render(
      <Harness
        value="<p>loaded</p>"
        onChange={onChange}
        onEditor={(editor) => {
          current = editor;
        }}
      />,
    );
    await waitFor(() => expect(current).not.toBeNull());
    expect(onChange).not.toHaveBeenCalled();
  });
});
