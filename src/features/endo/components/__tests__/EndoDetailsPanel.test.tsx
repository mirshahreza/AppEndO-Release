// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import React, { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ChangeSet } from '../../../../shared/api/contracts/ai/agentTypes';
import { ChatMarkdown } from '../../../../shared/ui/ChatMarkdown';
import { EndoDetailsPanel } from '../EndoDetailsPanel';
import { EndoLink } from '../EndoLink';
import { buildEndoRunData, parseEndoHref, type EndoLinkRef } from '../../lib/endoLinks';

afterEach(() => {
  cleanup();
});

const run = buildEndoRunData({
  toolSteps: [{
    id: 'call_1',
    name: 'run_tests',
    args: { files: ['src/a.test.ts'] },
    status: 'done',
    result: { ok: true, summary: '12 passed', data: { output: 'PASS src/a.test.ts (12 tests)' } },
  }],
  vibeProposal: {
    changeSets: [{ kind: 'file_patch', id: 'cs1', title: 'Edit a', path: 'src/a.ts', beforeContent: 'const a = 1;\n', content: 'const a = 2;\n' }] as unknown as ChangeSet[],
  },
});

const Harness: React.FC<{ content: string }> = ({ content }) => {
  const [open, setOpen] = useState<EndoLinkRef | null>(null);
  return (
    <>
      <ChatMarkdown
        content={content}
        renderLink={(text, href, key) => {
          const linkRef = parseEndoHref(href);
          return linkRef ? <EndoLink key={key} text={text} linkRef={linkRef} run={run} onOpen={setOpen} /> : null;
        }}
      />
      {open ? <EndoDetailsPanel linkRef={open} run={run} onClose={() => setOpen(null)} /> : null}
    </>
  );
};

describe('EndO details side panel (#201 phase 1)', () => {
  it('clicking a test link opens the panel with the full tool output and the run log', () => {
    render(<Harness content="Tests [passed](endo://test/call_1)." />);
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByText('passed'));
    const panel = screen.getByRole('dialog');
    expect(panel.textContent).toContain('PASS src/a.test.ts (12 tests)');
    expect(panel.textContent).toContain('Run log');
    fireEvent.click(screen.getByLabelText('Close details'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('a file link shows the full diff; Enter opens and Escape closes', () => {
    const { container } = render(<Harness content="Changed [a.ts](endo://file/src/a.ts)." />);
    const link = screen.getByText('a.ts');
    fireEvent.keyDown(link, { key: 'Enter' });
    expect(container.ownerDocument.querySelector('[data-diff-kind="remove"]')?.textContent).toContain('const a = 1;');
    expect(container.ownerDocument.querySelector('[data-diff-kind="add"]')?.textContent).toContain('const a = 2;');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
