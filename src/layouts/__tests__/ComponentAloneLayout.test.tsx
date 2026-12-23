// @vitest-environment jsdom
import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useShellHeaderOverrideContext } from '../adminShell/ShellHeaderOverrideContext';
import { ComponentAloneLayout } from '../ComponentAloneLayout';

vi.mock('../../app/platform/ShellRouteOutlet', () => ({
  ShellRouteOutlet: () => {
    useShellHeaderOverrideContext();
    return <div data-testid="page" />;
  },
}));

describe('ComponentAloneLayout', () => {
  it('renders a page that sets the shell header', () => {
    render(<ComponentAloneLayout />);
    expect(screen.getByTestId('page')).toBeTruthy();
  });
});
