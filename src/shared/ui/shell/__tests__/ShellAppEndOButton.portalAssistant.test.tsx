// @vitest-environment jsdom
import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ShellAppEndOButton } from '../ShellAppEndOButton';

describe('ShellAppEndOButton portal assistant identity (#32)', () => {
  it('shows the portal icon when one is set', () => {
    const { container } = render(
      <ShellAppEndOButton
        isOpen={false}
        onOpenChange={vi.fn()}
        openAriaLabel="Open Sara"
        closeAriaLabel="Close Sara"
        displayName="Sara"
        iconUrl="/assets/workspace/portals/shop/assistant.png"
      />,
    );
    expect(screen.getByRole('button', { name: 'Open Sara' })).toBeTruthy();
    expect(container.querySelector('img')?.getAttribute('src')).toBe('/assets/workspace/portals/shop/assistant.png');
  });

  it('falls back to the built-in Bot icon', () => {
    const { container } = render(
      <ShellAppEndOButton
        isOpen={false}
        onOpenChange={vi.fn()}
        openAriaLabel="Open EndO"
        closeAriaLabel="Close EndO"
        displayName="EndO"
      />,
    );
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('svg.appendo-bot-icon')).toBeTruthy();
  });
});
