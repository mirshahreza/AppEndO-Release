/** @vitest-environment jsdom */
import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { FloatingPanelShell } from '../FloatingPanelShell';

const bounds = { minWidth: 280, maxWidth: 900, minHeight: 200 };

afterEach(cleanup);

describe('FloatingPanelShell on phone', () => {
  it('fills the screen for a workspace window', () => {
    render(<FloatingPanelShell open onClose={() => {}} title="Window" bounds={bounds} defaultWidth={680} defaultHeight={400}>body</FloatingPanelShell>);
    expect(screen.getByRole('dialog').className).toContain('max-sm:w-full!');
  });

  it('keeps a narrow toolbox floating', () => {
    render(<FloatingPanelShell open onClose={() => {}} title="Tools" bounds={bounds} defaultWidth={300} defaultHeight={400}>body</FloatingPanelShell>);
    expect(screen.getByRole('dialog').className).not.toContain('max-sm:w-full!');
  });
});
