// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ChatMarkdown } from '../ChatMarkdown';

describe('ChatMarkdown while text streams (#326)', () => {
  it('renders only the block that changed', () => {
    const renderLink = vi.fn((text: string, _href: string, key: string) => <b key={key}>{text}</b>);
    const first = '# Title\n\nSee [one](endo://test/1).\n\nThen [two](endo://test/2)';
    const { rerender, container } = render(<ChatMarkdown content={first} renderLink={renderLink} />);
    renderLink.mockClear();
    rerender(<ChatMarkdown content={`${first} and more`} renderLink={renderLink} />);
    expect(renderLink.mock.calls.map((call) => call[0])).toEqual(['two']);
    expect(container.textContent).toContain('and more');
    expect(container.textContent).toContain('one');
  });
});
