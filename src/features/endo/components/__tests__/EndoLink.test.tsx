// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ChatMarkdown } from '../../../../shared/ui/ChatMarkdown';
import { EndoLink } from '../EndoLink';
import { buildEndoRunData, parseEndoHref } from '../../lib/endoLinks';

afterEach(() => {
  cleanup();
});

const run = buildEndoRunData({
  toolSteps: [{ id: 'call_1', name: 'run_tests', args: {}, status: 'done', result: { ok: true, summary: '12 passed' } }],
});

const renderLink = (text: string, href: string, key: string) => {
  const linkRef = parseEndoHref(href);
  return linkRef ? <EndoLink key={key} text={text} linkRef={linkRef} run={run} /> : null;
};

describe('EndoLink in chat markdown (#201)', () => {
  it('renders an endo link with a hover card from the run data', () => {
    const { container } = render(
      <ChatMarkdown content="Tests [passed](endo://test/call_1) and see [docs](https://example.com)." renderLink={renderLink} />,
    );
    expect(container.querySelector('a[href^="endo:"]')).toBeNull();
    expect(container.querySelector('a[href="https://example.com"]')).not.toBeNull();
    const link = screen.getByText('passed');
    expect(screen.queryByRole('tooltip')).toBeNull();
    fireEvent.mouseEnter(link);
    const tip = screen.getByRole('tooltip');
    expect(tip.textContent).toContain('run_tests');
    expect(tip.textContent).toContain('12 passed');
    fireEvent.mouseLeave(link);
    expect(screen.queryByRole('tooltip')).toBeNull();
  });

  it('opens on keyboard focus and shows a muted card for ids not in the run', () => {
    render(<ChatMarkdown content="[it](endo://file/src/none.ts)" renderLink={renderLink} />);
    fireEvent.focus(screen.getByText('it'));
    expect(screen.getByRole('tooltip').textContent).toContain('Not found in this run.');
  });

  it('without a renderer an endo link is plain text, never a raw href', () => {
    const { container } = render(<ChatMarkdown content="see [file](endo://file/src/a.ts)" />);
    expect(container.querySelector('a')).toBeNull();
    expect(container.textContent).toBe('see file');
  });
});
